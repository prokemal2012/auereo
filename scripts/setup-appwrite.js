import {Client, TablesDB, TablesDBIndexType} from 'node-appwrite';

const endpoint = process.env.APPWRITE_ENDPOINT || 'https://fra.cloud.appwrite.io/v1';
const project = process.env.APPWRITE_PROJECT_ID || '6b2ebf4b00153a2d41f7';
const databaseId = process.env.APPWRITE_DATABASE_ID || 'auereo';
const tableId = process.env.APPWRITE_STORE_TABLE_ID || 'auereo_store';
const encryptPayload = process.env.APPWRITE_ENCRYPT_PAYLOAD === 'true';
const key = process.env.APPWRITE_API_KEY;

if (!key) throw new Error('Set APPWRITE_API_KEY before running npm run appwrite:setup. Never put this key in browser code.');

const tables = new TablesDB(new Client().setEndpoint(endpoint).setProject(project).setKey(key));
const ignoreConflict = async operation => {
  try { return await operation(); }
  catch (error) { if (error?.code !== 409) throw error; }
};
const resourceExists = async operation => {
  try {
    await operation();
    return true;
  } catch (error) {
    if (error?.code === 404) return false;
    throw error;
  }
};
const waitForColumns = async () => {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const result = await tables.listColumns({databaseId, tableId});
    const wanted = result.columns.filter(column => ['bucket', 'entryKey', 'payload'].includes(column.key));
    if (wanted.length === 3 && wanted.every(column => column.status === 'available')) return;
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  throw new Error('Appwrite columns did not become available in time. Check the Appwrite Console and run setup again.');
};

if (!(await resourceExists(() => tables.get({databaseId})))) {
  await tables.create({databaseId, name: 'Auereo Identity'});
  console.log(`Created database: ${databaseId}`);
}

if (!(await resourceExists(() => tables.getTable({databaseId, tableId})))) {
  await tables.createTable({databaseId, tableId, name: 'Auereo secure store', permissions: [], rowSecurity: false, enabled: true});
  console.log(`Created table: ${tableId}`);
}

const existingColumns = await tables.listColumns({databaseId, tableId});
const columnKeys = new Set(existingColumns.columns.map(column => column.key));
const columnOperations = [
  ['bucket', () => tables.createStringColumn({databaseId, tableId, key: 'bucket', size: 32, required: true})],
  ['entryKey', () => tables.createStringColumn({databaseId, tableId, key: 'entryKey', size: 255, required: true})],
  ['payload', () => tables.createLongtextColumn({databaseId, tableId, key: 'payload', required: true, encrypt: encryptPayload})]
];
await Promise.all(columnOperations
  .filter(([columnKey]) => !columnKeys.has(columnKey))
  .map(([, createColumn]) => ignoreConflict(createColumn)));

await waitForColumns();

const existingIndexes = await tables.listIndexes({databaseId, tableId});
if (!existingIndexes.indexes.some(index => index.key === 'bucket_entry')) {
  await ignoreConflict(() => tables.createIndex({databaseId, tableId, key: 'bucket_entry', type: TablesDBIndexType.Unique, columns: ['bucket', 'entryKey']}));
}

console.log(`Appwrite storage is ready: ${databaseId}/${tableId}`);
console.log(`Payload column encryption: ${encryptPayload ? 'Appwrite managed' : 'disabled (free-tier compatible)'}`);
