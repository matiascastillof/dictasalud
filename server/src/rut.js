// RUT chileno: cuerpo de 7-8 dígitos + dígito verificador (0-9 o K).
// Se guarda limpio, sin puntos ni guion: "123456785" o "12345678K".

/** Deja solo dígitos y una K final. */
export function limpiarRut(valor) {
  const c = String(valor ?? '').toUpperCase().replace(/[^0-9K]/g, '');
  if (!c) return '';
  return (c.slice(0, -1).replace(/K/g, '') + c.slice(-1)).slice(0, 9);
}

function calcularDv(cuerpo) {
  let suma = 0;
  let factor = 2;
  for (let i = cuerpo.length - 1; i >= 0; i--) {
    suma += Number(cuerpo[i]) * factor;
    factor = factor === 7 ? 2 : factor + 1;
  }
  const r = 11 - (suma % 11);
  return r === 11 ? '0' : r === 10 ? 'K' : String(r);
}

/** true si el RUT (ya limpio) tiene un dígito verificador correcto. */
export function rutValido(rut) {
  if (!/^[0-9]{7,8}[0-9K]$/.test(rut)) return false;
  return calcularDv(rut.slice(0, -1)) === rut.slice(-1);
}
