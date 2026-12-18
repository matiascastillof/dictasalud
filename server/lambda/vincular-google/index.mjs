/*
 * Lambda "Pre sign-up" del grupo de usuarios de Cognito.
 *
 * Cuando alguien entra por primera vez con Google y ya existe una cuenta con
 * correo y contraseña confirmada con el mismo correo (verificado por Google),
 * vincula la identidad de Google a esa cuenta. Así el médico conserva su `sub`
 * (que es su id en la base) y ve sus mismas consultas.
 *
 * Si no hay cuenta previa, no hace nada y Cognito crea un usuario nuevo de Google.
 * El SDK v3 viene incluido en el runtime de Node.js de Lambda: no hay dependencias.
 */
import {
  AdminLinkProviderForUserCommand,
  CognitoIdentityProviderClient,
  ListUsersCommand,
} from '@aws-sdk/client-cognito-identity-provider'

const cognito = new CognitoIdentityProviderClient({})

const atributo = (usuario, nombre) => usuario.Attributes?.find((a) => a.Name === nombre)?.Value

export const handler = async (event) => {
  if (event.triggerSource !== 'PreSignUp_ExternalProvider') return event

  // event.userName llega como "google_<sub de Google>".
  const separador = event.userName.indexOf('_')
  const proveedor = event.userName.slice(0, separador).toLowerCase()
  const idExterno = event.userName.slice(separador + 1)
  if (proveedor !== 'google' || !idExterno) return event

  const attrs = event.request.userAttributes ?? {}
  const correo = String(attrs.email ?? '').trim().toLowerCase()
  if (!correo || attrs.email_verified !== 'true' || /["\\]/.test(correo)) return event

  const { Users = [] } = await cognito.send(
    new ListUsersCommand({ UserPoolId: event.userPoolId, Filter: `email = "${correo}"`, Limit: 10 }),
  )
  const existente = Users.find(
    (u) =>
      u.UserStatus === 'CONFIRMED' &&
      u.Enabled &&
      atributo(u, 'email_verified') === 'true',
  )
  if (!existente) return event

  await cognito.send(
    new AdminLinkProviderForUserCommand({
      UserPoolId: event.userPoolId,
      DestinationUser: { ProviderName: 'Cognito', ProviderAttributeValue: existente.Username },
      SourceUser: {
        ProviderName: 'Google',
        ProviderAttributeName: 'Cognito_Subject',
        ProviderAttributeValue: idExterno,
      },
    }),
  )
  console.log('Google vinculado a una cuenta existente', { usuario: existente.Username })
  return event
}
