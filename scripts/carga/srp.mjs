// Inicio de sesión en Cognito con USER_SRP_AUTH (el único flujo habilitado en el cliente web),
// sin dependencias: BigInt + node:crypto. Devuelve el IdToken.
import { createHash, createHmac, randomBytes } from 'node:crypto';

const N_HEX =
  'FFFFFFFFFFFFFFFFC90FDAA22168C234C4C6628B80DC1CD129024E088A67CC74020BBEA63B139B22514A08798E3404DD' +
  'EF9519B3CD3A431B302B0A6DF25F14374FE1356D6D51C245E485B576625E7EC6F44C42E9A637ED6B0BFF5CB6F406B7ED' +
  'EE386BFB5A899FA5AE9F24117C4B1FE649286651ECE45B3DC2007CB8A163BF0598DA48361C55D39A69163FA8FD24CF5F' +
  '83655D23DCA3AD961C62F356208552BB9ED529077096966D670C354E4ABC9804F1746C08CA18217C32905E462E36CE3B' +
  'E39E772C180E86039B2783A2EC07A28FB5C55DF06F4C52C9DE2BCBF6955817183995497CEA956AE515D2261898FA0510' +
  '15728E5A8AAAC42DAD33170D04507A33A85521ABDF1CBA64ECFB850458DBEF0A8AEA71575D060C7DB3970F85A6E1E4C7' +
  'ABF5AE8CDB0933D71E8C94E04A25619DCEE3D2261AD2EE6BF12FFA06D98A0864D87602733EC86A64521F2B18177B200C' +
  'BBE117577A615D6C770988C0BAD946E208E24FA074E5AB3143DB5BFCE0FD108E4B82D120A93AD2CAFFFFFFFFFFFFFFFF';
const N = BigInt('0x' + N_HEX);
const g = 2n;

function modPow(b, e, m) {
  let r = 1n;
  b %= m;
  while (e > 0n) {
    if (e & 1n) r = (r * b) % m;
    e >>= 1n;
    b = (b * b) % m;
  }
  return r;
}
const mod = (a, m) => ((a % m) + m) % m;
function padHex(v) {
  let h = typeof v === 'bigint' ? v.toString(16) : v;
  if (h.length % 2) h = '0' + h;
  else if ('89abcdefABCDEF'.includes(h[0])) h = '00' + h;
  return h;
}
const hashHex = (hex) => createHash('sha256').update(Buffer.from(hex, 'hex')).digest('hex');
const big = (hex) => BigInt('0x' + hex);
const k = big(hashHex(padHex(N) + padHex(g)));

function nowString() {
  const d = new Date();
  const dias = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const meses = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const p = (n) => String(n).padStart(2, '0');
  return `${dias[d.getUTCDay()]} ${meses[d.getUTCMonth()]} ${d.getUTCDate()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())} UTC ${d.getUTCFullYear()}`;
}

async function cognito(region, target, body) {
  const res = await fetch(`https://cognito-idp.${region}.amazonaws.com/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-amz-json-1.1', 'X-Amz-Target': `AWSCognitoIdentityProviderService.${target}` },
    body: JSON.stringify(body),
  });
  const json = await res.json();
  if (!res.ok) throw Object.assign(new Error(`${target}: ${json.__type ?? res.status} ${json.message ?? ''}`), { status: res.status, tipo: json.__type });
  return json;
}

export async function iniciarSesion({ userPoolId, clientId, email, password }) {
  const region = userPoolId.split('_')[0];
  const pool = userPoolId.split('_')[1];
  let a, A;
  do {
    a = big(randomBytes(128).toString('hex'));
    A = modPow(g, a, N);
  } while (A % N === 0n);

  const r1 = await cognito(region, 'InitiateAuth', {
    AuthFlow: 'USER_SRP_AUTH',
    ClientId: clientId,
    AuthParameters: { USERNAME: email, SRP_A: A.toString(16) },
  });
  if (r1.ChallengeName !== 'PASSWORD_VERIFIER') throw new Error('Desafío inesperado: ' + r1.ChallengeName);
  const p = r1.ChallengeParameters;
  const B = big(p.SRP_B);
  const userId = p.USER_ID_FOR_SRP;
  const u = big(hashHex(padHex(A) + padHex(B)));
  const ih = createHash('sha256').update(`${pool}${userId}:${password}`).digest('hex');
  const x = big(hashHex(padHex(p.SALT) + ih));
  const gx = modPow(g, x, N);
  const S = modPow(mod(B - k * gx, N), a + u * x, N);
  const prk = createHmac('sha256', Buffer.from(padHex(u), 'hex')).update(Buffer.from(padHex(S), 'hex')).digest();
  const K = createHmac('sha256', prk).update(Buffer.concat([Buffer.from('Caldera Derived Key'), Buffer.from([1])])).digest().subarray(0, 16);
  const ts = nowString();
  const firma = createHmac('sha256', K)
    .update(Buffer.concat([Buffer.from(pool), Buffer.from(userId), Buffer.from(p.SECRET_BLOCK, 'base64'), Buffer.from(ts)]))
    .digest('base64');

  const r2 = await cognito(region, 'RespondToAuthChallenge', {
    ChallengeName: 'PASSWORD_VERIFIER',
    ClientId: clientId,
    ChallengeResponses: {
      USERNAME: userId,
      PASSWORD_CLAIM_SECRET_BLOCK: p.SECRET_BLOCK,
      PASSWORD_CLAIM_SIGNATURE: firma,
      TIMESTAMP: ts,
    },
  });
  if (!r2.AuthenticationResult) throw new Error('Sin token: ' + (r2.ChallengeName ?? 'desconocido'));
  return r2.AuthenticationResult.IdToken;
}
