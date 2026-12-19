import { one, query } from './db.js';
import { HttpError } from './http.js';
import { listContracts } from './contracts.js';

export const CLIENT_STATUSES = ['lead', 'contract_sent', 'active', 'paused', 'churned'];
const isId = (id) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id || '');
const clean = (value, max = 200) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

function readClient(input) {
  const c = {
    business_name: clean(input.business_name),
    contact_name: clean(input.contact_name),
    contact_title: clean(input.contact_title) || 'Owner',
    email: clean(input.email),
    phone: clean(input.phone, 40),
    client_address: clean(input.client_address, 300),
    status: input.status || 'lead',
    notes: String(input.notes ?? '').slice(0, 10_000)
  };
  const errors = {};
  if (!c.business_name) errors.business_name = 'Enter the business name.';
  if (c.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email)) errors.email = 'Enter a valid email address.';
  if (!CLIENT_STATUSES.includes(c.status)) errors.status = 'Choose a status.';
  if (Object.keys(errors).length) throw new HttpError(400, Object.values(errors)[0], { errors });
  return c;
}

export const listClients = () => query(`
  select c.*, count(k.id)::int as contract_count,
    coalesce(array_agg(distinct k.package_key) filter (where k.id is not null and k.status <> 'void'), '{}') as packages,
    greatest(c.updated_at, max(k.updated_at)) as last_activity
  from arveno_clients c left join arveno_contracts k on k.client_id = c.id
  group by c.id order by last_activity desc`);

export async function getClient(id) {
  const client = isId(id) && await one('select * from arveno_clients where id = $1', [id]);
  if (!client) throw new HttpError(404, 'That client was not found.');
  return { client, contracts: await listContracts(id) };
}

export async function createClient(input) {
  const c = readClient(input);
  return one(`insert into arveno_clients (business_name, contact_name, contact_title, email, phone, client_address, status, notes)
    values ($1,$2,$3,$4,$5,$6,$7,$8) returning *`, Object.values(c));
}

export async function updateClient(id, input) {
  const { client } = await getClient(id);
  const c = readClient({ ...client, ...input });
  return one(`update arveno_clients set business_name=$1, contact_name=$2, contact_title=$3, email=$4, phone=$5,
    client_address=$6, status=$7, notes=$8, updated_at=now() where id=$9 returning *`, [...Object.values(c), id]);
}
