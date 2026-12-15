const encoder = new TextEncoder();
const format = 'so-chi-tieu-aes-gcm-v1';

function encode(bytes: Uint8Array) {
  const chunks = [];
  for (let i = 0; i < bytes.length; i += 32768)
    chunks.push(String.fromCharCode(...bytes.subarray(i, i + 32768)));
  return btoa(chunks.join(''));
}
function decode(value: string) {
  return Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
}

async function derive(password: string, salt: Uint8Array<ArrayBuffer>) {
  const secret = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, [
    'deriveKey',
  ]);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 600000, hash: 'SHA-256' },
    secret,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function encryptBackup(json: string, password: string) {
  if (password.length < 10) throw Error('Dùng mật khẩu ít nhất 10 ký tự.');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await derive(password, salt);
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoder.encode(json));
  return JSON.stringify({
    format,
    salt: encode(salt),
    iv: encode(iv),
    data: encode(new Uint8Array(encrypted)),
  });
}

export async function openBackup(text: string, password: string) {
  let file;
  try {
    file = JSON.parse(text);
  } catch {
    return text;
  }
  if (file?.format !== format) return text;
  if (!password) throw Error('Nhập mật khẩu rồi chọn lại tệp đã mã hóa.');
  try {
    const salt = decode(file.salt);
    const iv = decode(file.iv);
    if (iv.length !== 12 || salt.length !== 16) throw Error();
    const key = await derive(password, salt);
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, decode(file.data));
    return new TextDecoder().decode(plain);
  } catch {
    throw Error('Sai mật khẩu hoặc tệp đã bị thay đổi. Hãy kiểm tra và chọn lại tệp.');
  }
}
