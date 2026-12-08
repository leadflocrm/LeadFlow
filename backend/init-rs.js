import { MongoClient } from 'mongodb';

// Use directConnection=true to connect to a node that isn't part of a replica set yet
const uri = 'mongodb://127.0.0.1:27017/?directConnection=true';
const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });

async function init() {
  try {
    console.log('Connecting to MongoDB...');
    await client.connect();
    console.log('Connected!');
    
    const admin = client.db('admin');
    console.log('Initiating Replica Set...');
    await admin.command({ replSetInitiate: {
        _id: "rs0",
        members: [
            { _id: 0, host: "127.0.0.1:27017" }
        ]
    }});
    console.log('✅ Replica set initiated!');
  } catch (err) {
    if (err.message.includes('already initialized')) {
      console.log('ℹ️ Replica set already initialized.');
    } else {
      console.error('❌ Error:', err.message);
    }
  } finally {
    await client.close();
    process.exit(0);
  }
}

init();
