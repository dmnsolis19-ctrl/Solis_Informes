// Genera las llaves VAPID para los avisos push. Úsalo una sola vez y guarda cada valor como secreto de Cloudflare:
//   npx wrangler secret put VAPID_PUBLIC_KEY      (pega la llave pública)
//   npx wrangler secret put VAPID_PRIVATE_KEY     (pega la llave privada)
// La llave privada no se comparte ni se sube a GitHub.
import {generateKeyPairSync} from 'node:crypto';
const {publicKey, privateKey} = generateKeyPairSync('ec', {namedCurve: 'prime256v1'});
const pub = publicKey.export({format: 'jwk'}), priv = privateKey.export({format: 'jwk'});
const raw = Buffer.concat([Buffer.from([4]), Buffer.from(pub.x, 'base64url'), Buffer.from(pub.y, 'base64url')]).toString('base64url');
console.log('VAPID_PUBLIC_KEY=' + raw + '\nVAPID_PRIVATE_KEY=' + priv.d + '\n\nGuarda cada uno con «npx wrangler secret put NOMBRE». No compartas la privada.');
