# Prueba de carga, segunda ronda: punto de quiebre, Cognito, Lambda y audios pesados

**Fecha:** 15 de diciembre de 2026, de 00:13 a 00:40 (hora de Chile). Producción.
**Costo estimado:** ~0,16 USD. Sumado a la primera ronda, ~0,35 USD en total. Transcribe no se llamó nunca.

## Resumen

| Qué se probó | Resultado |
|---|---|
| Quiebre de la API | Aguanta **~300–350 llamadas/s** (1.000 usuarios con dictado cada ~15 s). Ahí el núcleo de Node llega al 100% y la p95 sube a ~1,2 s. **A las 00:18 la API se cayó** por un bug (detalle abajo). Estuvo 5 s abajo y systemd la levantó sola. |
| Recuperación | Al cortar la carga, el testigo volvió a su latencia normal (350–840 ms) en menos de 1 minuto. |
| Cognito (inicio de sesión) | 25 inicios/s (500 seguidos): 0 errores, p95 1,5 s. A 40 inicios/s el límite lo puso mi equipo, no AWS (ver detalle). Cognito no rechazó a nadie. |
| Lambda → RDS | 1.000 resultados procesados. El 98% quedó listo en ~30 s; los 20 restantes fallaron en el arranque en frío y AWS los reintentó solo a los 5 min. Nunca hubo más de 11 conexiones a la base. |
| Audios pesados | Hasta 100 MB (~104 min de MP3 a 128 kbps) funcionan. **Más de 100 MB se rechaza** (2 h de MP3 o cualquier WAV de más de ~10 min). |
| URL firmada (2 min) | Una subida lenta de 3 min y 8 s **funciona**: el plazo se cuenta al empezar. Si la subida *empieza* después de 2 min, S3 la rechaza. |
| RAM | EC2: siempre quedaron ≥ 2,4 GB libres de 3,8. RDS: mínimo 104 MB libres de 1 GB (ya está en ~120 MB en reposo). |

---

## 1. Fase A: quiebre de la API

Se usaron los mismos 1.000 usuarios con la pausa entre dictados bajada a 15 s. Estaban planeados escalones de 8 y 5 s, pero se cortó antes por la caída.

| Medida | 1ª ronda (pausa 30 s) | 2ª ronda (pausa 15 s) |
|---|---|---|
| Llamadas por segundo | 211 | **300 promedio, ~350 en régimen** |
| p50 / p95 / p99 API | 366 / 527 / 836 ms | 686 / 1.281 / 2.206 ms |
| CPU EC2 (máx 5 s) | 50% | **62%** (núcleo de Node lleno, más Nginx y el sistema) |
| CPU RDS (máx por minuto) | 14% | **44%** |
| Conexiones a la base | 10 de 10 | 10 de 10 |
| Errores | 0,03% | 3,8% |

**Por intervalo de 30 s:**

| Hora (Chile) | Llamadas | Errores | p95 |
|---|---|---|---|
| 00:15:41 | 5.207 | 0 | 749 ms |
| 00:16:11 | 8.901 | 515 (ingreso de usuarios, timeouts de red) | 2.003 ms |
| 00:16:41 | 10.485 | 126 | 1.289 ms |
| 00:17:11 | 10.558 | 5 | 1.151 ms |
| 00:17:41 | 10.668 | 0 | 1.095 ms |
| 00:18:11 | 8.237 | **1.430 (caída de la API: 502)** | 1.065 ms |

**Conclusión:** con un solo proceso de Node, el techo práctico es de **~300–350 llamadas por segundo**. Con un uso real de ~0,011 llamadas por segundo por médico, eso equivale a unos **25.000–30.000 médicos dictando en la misma hora**. Es una cifra gruesa, pero el margen es amplio.

### El bug que tumbó la API

`journalctl` muestra un error de PostgreSQL `25P03` (*idle_in_transaction_session_timeout*) que nadie captura, y que termina el proceso.

1. `DELETE /api/transcripciones/:id` abre una transacción, borra en S3 y **llama a Transcribe (`DeleteTranscriptionJob`) sin cerrar la transacción**.
2. Bajo carga, AWS frena esa llamada (`ThrottlingException`, cientos en el log). El SDK reintenta con espera, y la transacción queda inactiva más de 30 s.
3. PostgreSQL corta esa conexión. El error llega a una conexión que está en uso y no tiene manejador de `error`, así que **Node termina el proceso completo** y todos los usuarios reciben 502 hasta que systemd lo reinicia.

`/iniciar` tiene el mismo patrón: HEAD y GET en S3 y `StartTranscriptionJob` dentro de la transacción.

### Arreglo preparado (commit `2ebe1dc`, sin desplegar)

| Archivo | Cambio |
|---|---|
| `server/src/db.js` | `transaccion()` escucha el `error` de la conexión prestada. Si PostgreSQL la corta, la petición responde 500 y la conexión se descarta, **pero el proceso sigue vivo**. |
| `server/src/rutas/transcripciones.js` · iniciar | Ahora tiene 3 pasos. (a) Una transacción corta valida estado y cuota y **reserva** la fila (`iniciado_en = now()`, vence a los 2 min). (b) S3 y Transcribe **sin transacción abierta**. (c) Una consulta corta pasa la fila a "procesando". Si AWS falla, se libera la reserva y se responde 503 como antes. La reserva cuenta para la cuota de 2 en proceso; si llega otra petición igual o un borrado, recibe "ocupado" (429) al instante. |
| ídem · borrar | Lee la fila, borra los archivos en S3, borra la fila con una consulta corta y **después** llama a `DeleteTranscriptionJob`, ya sin ninguna conexión de la base tomada. |
| ídem · crear | La firma de la URL se hace antes de abrir la transacción. |
| `server/test/db.test.js` (nuevo) | Simula el corte 25P03 en medio de una transacción. **Falla con el código actual de producción y pasa con el arreglo.** |
| `server/test/transcripciones.test.js` | 3 pruebas nuevas con Transcribe "lento". Verifican que no queda ninguna conexión `idle in transaction` durante iniciar ni durante borrar, que la reserva bloquea dobles inicios y borrados, y que se libera si AWS falla. |

**Estado de las pruebas:** las que no usan base (9) pasan. Las de la API con base (las 3 nuevas más las 16 existentes) necesitan PostgreSQL de pruebas (`TEST_DATABASE_URL`), que no hay en el notebook, así que **no las pude correr**. Conviene correrlas antes de desplegar.

**Para desplegar** (cuando des el OK): `git pull` en el EC2 y `sudo systemctl restart dictasalud-api`. Son ~2 s sin servicio. No hay cambios en la base de datos.

**Pendiente opcional:** 2 procesos de Node (los 2 núcleos) y pool de 20 conexiones.

Esto no se podía ver con usuarios reales todavía: se necesitan cientos de borrados por segundo para que AWS frene `DeleteTranscriptionJob`.

---

## 2. Cognito

El límite de la cuenta es de 120 operaciones por segundo, y cada inicio de sesión usa 2, o sea un máximo de ~60 inicios/s. Se probó sin superar el 70%.

| Ráfaga | Inicios | Duración | OK | p50 | p95 | Errores |
|---|---|---|---|---|---|---|
| 25 por s | 500 | 21 s | 500 | 617 ms | 1.474 ms | 0 |
| 40 por s | 400 | 13 s | 274 | 2.313 ms | 5.776 ms | 126 "fetch failed" |

A 40 por segundo, los fallos fueron conexiones que *mi equipo* no logró abrir. El cálculo SRP de cada inicio de sesión gasta CPU en el cliente y saturó el generador. **Cognito no respondió ningún "TooManyRequests"**. En la vida real cada médico hace ese cálculo en su propio navegador.

Para tu escala, 25 inicios por segundo son 1.500 por minuto. Una "hora punta" de 8 AM con miles de médicos entrando en el mismo minuto está muy lejos. Si algún día hace falta, el límite de Cognito se puede pedir más alto.

---

## 3. Lambda → RDS

Se crearon 1.000 transcripciones falsas en estado "procesando", solo de cuentas de prueba, con un resultado falso en S3 ("Texto de prueba de carga."). Luego se enviaron 1.000 avisos de "terminado" a la cola, igual que los que manda Transcribe.

- **Hallazgo:** tu cuenta permite solo **10 Lambdas a la vez**, el límite que AWS les pone a las cuentas nuevas. Hubo 94 frenadas por ese tope, y SQS las reintentó sin perder nada.
- **Conexiones a la base:** máximo 11 (10 Lambdas + 1), de 78 posibles. La API y las Lambdas no compiten por conexiones.
- **Tiempos:** la cola se vació en ~30 s y 980 quedaron "completadas" al primer intento. 20 fallaron en el arranque en frío (las 10 primeras Lambdas abrieron conexión a la vez) y quedaron listas al reintento automático, **5 minutos después** (es la visibilidad de la cola). Nada llegó a la cola de errores (DLQ).
- **CPU RDS** en esta fase: máx 15%.

**Sugerencias:**
- Pedir a AWS subir la concurrencia de Lambda (por defecto debería ser 1.000; las cuentas nuevas parten en 10). Es gratis. Igual conviene fijar un máximo, por ejemplo 20, en el disparador de SQS para proteger las conexiones de la base.
- Bajar la visibilidad de la cola de 300 s a ~90 s, para que un reintento tarde 1,5 min y no 5.

---

## 4. Audios pesados (fase B)

Las subidas salen de mi conexión (~7–10 Mbps de subida). El servidor no participa: el audio va directo a S3.

| Equivale a (MP3 128 kbps) | Tamaño | Resultado | Tiempo de subida |
|---|---|---|---|
| 7 min | 6,7 MB | OK | 17 s |
| 15 min | 14,4 MB | OK | 26 s |
| 30 min | 28,8 MB | OK | 26 s |
| 60 min | 57,6 MB | OK | 70 s |
| 90 min | 86,4 MB | OK | 73 s |
| 104 min | 99,8 MB | OK | 82 s |
| 2 h | 115 MB | **Rechazado (413, "supera 100 MB")** | — |
| 2 h en WAV | 1,27 GB | **Rechazado (413)** | — |
| 3 × 60 min en paralelo | 3 × 57,6 MB | OK | 141 s cada uno (comparten la conexión) |
| 7 min con internet lento (0,3 Mbps) | 6,7 MB | **OK**, aunque tardó 3 min 8 s | 188 s |
| Subida que empieza 130 s después de pedirla | 1 MB | **Rechazada por S3 (403)**; la API dice "audio no subido" | — |

**Qué cambia con audios largos:**
- **Carga del servidor:** nada. El EC2 solo lee 64 bytes de cada audio.
- **El límite de 100 MB es el único bloqueo real.** Un dictado de 2 horas pasa si viene comprimido como lo graba la web (webm/opus, mucho más liviano que MP3 a 128 kbps), pero no si alguien sube un MP3 de alta calidad o un WAV. Transcribe acepta hasta 2 GB y 4 h, así que se podría subir el límite a, por ejemplo, 500 MB sin costo extra.
- **Internet del médico:** a 10 Mbps, 100 MB tardan ~1,5 min. Con internet de consulta (3–5 Mbps), entre 3 y 5 min.
- **Costo:** Transcribe cobra por minuto de audio, no por peso. 2 h cuestan 0,72 USD.

---

## 5. Recursos durante toda la ronda

| | Peor momento | Comentario |
|---|---|---|
| CPU EC2 | 62% (5 s), 32% promedio de 5 min | Créditos de CPU: mínimo 575,1 de 576. Excedente cobrado: 0 USD. |
| RAM EC2 | 2,4 GB libres de 3,8 GB | Sobra RAM. El límite es la CPU de un núcleo. |
| CPU RDS | 44% (1 min) | Holgada. |
| RAM RDS | 104 MB libres de 1 GB | Justa ya en reposo (~120 MB). Si la base crece en datos, es lo primero que se queda corto (escenario B: db.t4g.small). |
| Conexiones RDS | 11 de 78 | Sin presión. |

---

## 6. Costo de la segunda ronda

| Concepto | USD |
|---|---|
| S3: 7.289 subidas livianas + 13 pesadas + 1.000 resultados falsos | ~0,08 |
| S3: lecturas, KMS (tope conservador) | ~0,05 |
| Lambda: 1.000 mensajes, ~460 GB-s | ~0,01 |
| SQS, Cognito, transferencia (dentro de lo gratis) | 0,00 |
| CPU extra EC2 | 0,00 |
| CloudWatch / consultas | ~0,02 |
| **Total** | **~0,16** |

Subir los ~600 MB de audios pesados fue gratis (la entrada de datos a AWS no se cobra). Se borraron en cuanto terminó cada prueba.

---

## 7. Limpieza

- Hecho: 1.001 cuentas `carga-*@prueba.invalid` borradas de Cognito (quedan tus 5 cuentas reales).
- Hecho: archivos de prueba borrados en S3 (audios y resultados). Los únicos que quedan son de un usuario real.
- Hecho: 1.223 transcripciones de prueba borradas en RDS. La cola y la DLQ están en 0.
- **Pendiente: 1.001 fichas de prueba y sus 1.997 filas de consumo.** El usuario de la API no tiene permiso para borrar fichas. El script lee la clave de administrador desde Secrets Manager, la pasa por ssh sin dejarla en pantalla ni en el historial, y borra solo las fichas `carga-*@prueba.invalid`. Córrelo desde el notebook:

```bash
~/Desktop/proyectos/Dictamed/scripts/carga/borrar-fichas-prueba.sh
```

Debe terminar con `DELETE 1001` y `quedan_de_prueba = 0`.

## 8. Prioridades sugeridas

1. **Desplegar el arreglo de la caída** (commit `2ebe1dc`), después de correr las pruebas con base. Es lo único que hoy puede dejar a todos sin servicio.
2. Pedir más concurrencia de Lambda y bajar la visibilidad de la cola a ~90 s.
3. Decidir el límite de tamaño de audio (100 MB → 500 MB) según cómo graban los médicos.
4. Correr la API en 2 procesos y subir el pool a ~20 conexiones cuando el uso lo pida.
5. Vigilar la RAM de la RDS.
