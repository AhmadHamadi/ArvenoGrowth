import { one, query, tx } from './db.js';
import { HttpError, sha256 } from './http.js';
import { DEFAULT_OFFER, SIGNERS } from './contract-model.js';
import { isDate } from './dates.js';
import { readSignature } from './png.js';

async function value(key, fallback) {
  const row = await one('select value_json from arveno_settings where key = $1', [key]);
  return row ? row.value_json : fallback;
}

const saveSql = `insert into arveno_settings (key, value_json) values ($1, $2::jsonb)
  on conflict (key) do update set value_json = excluded.value_json`;

export async function getSettings() {
  return {
    default_signer: await value('default_signer', 'salman'),
    offer: { ...DEFAULT_OFFER, ...await value('offer', {}) },
    signatures: await value('agency_signatures', {})
  };
}

export async function updateSettings(input) {
  if (!Object.hasOwn(SIGNERS, input.default_signer)) throw new HttpError(400, 'Choose a default signer.');
  const offer = input.offer || {};
  const percent = Number(offer.percent);
  if (!(percent > 0 && percent <= 100)) throw new HttpError(400, 'The setup-offer percent must be between 1 and 100.');
  if (!isDate(offer.deadline)) throw new HttpError(400, 'Enter a valid offer deadline.');
  await tx(async (t) => {
    await t.query(saveSql, ['default_signer', JSON.stringify(input.default_signer)]);
    await t.query(saveSql, ['offer', JSON.stringify({ enabled: offer.enabled === true, percent, deadline: offer.deadline })]);
  });
  return getSettings();
}

const assertSigner = (signer) => { if (!Object.hasOwn(SIGNERS, signer)) throw new HttpError(404, 'Unknown signer.'); };

async function setSignature(signer, fileId) {
  // Merge in SQL so saving one signer never overwrites the other.
  await query(
    `insert into arveno_settings (key, value_json) values ('agency_signatures', jsonb_build_object($1::text, $2::text))
     on conflict (key) do update set value_json = arveno_settings.value_json || excluded.value_json`,
    [signer, fileId]
  );
}

export async function saveSignature(signer, dataUrl) {
  assertSigner(signer);
  const bytes = readSignature(dataUrl, 'Draw or upload a signature first.');
  const file = await one(
    "insert into arveno_files (kind, mime, bytes, sha256) values ('agency_signature', 'image/png', $1, $2) returning id",
    [bytes, sha256(bytes)]
  );
  await setSignature(signer, file.id);
}

/** Old images stay in arveno_files because existing agreements reference them. */
export async function removeSignature(signer) {
  assertSigner(signer);
  await setSignature(signer, null);
}

export const getFile = (id) => (id ? one('select * from arveno_files where id = $1', [id]) : null);

export async function signatureFor(signer) {
  assertSigner(signer);
  return getFile((await getSettings()).signatures[signer]);
}
