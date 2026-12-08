import mongoose from 'mongoose';
import dotenv from 'dotenv';
import Lead from './models/Lead.js';

dotenv.config();

const seedLeads = async () => {
  try {
    await mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/marketing_db');
    console.log('Connected to MongoDB...');

    await Lead.deleteMany({});
    console.log('Deleted existing leads.');

    const dummyLeads = [];
    const names = ['John', 'Jane', 'Michael', 'Emily', 'Chris', 'Sarah', 'David', 'Laura', 'Robert', 'Jessica'];
    const lastNames = ['Smith', 'Doe', 'Johnson', 'Brown', 'Taylor', 'Wilson', 'Anderson', 'Thomas', 'Jackson', 'White'];
    const companies = ['TechCorp', 'Innovate Solutions', 'Nexus Core', 'Vortex Systems', 'BlueWave Inc', 'Stellar Logic', 'Quantum Reach', 'Zenith Group', 'Apex Dynamics', 'Velocity Labs'];
    const users = ['Alice Johnson', 'Bob Smith', 'Charlie Garcia', 'Diana Prince', 'Ethan Hunt'];
    const sources = ['Google Ads', 'Direct', 'Referral', 'LinkedIn', 'Webinar', 'Facebook', 'Organic'];
    const statuses = ['New', 'Contacted', 'In Progress', 'Closed', 'Lost'];

    for (let i = 1; i <= 100; i++) {
      const firstName = names[Math.floor(Math.random() * names.length)];
      const lastName = lastNames[Math.floor(Math.random() * lastNames.length)];
      
      const randomDays = Math.floor(Math.random() * 14);
      const createdAt = new Date();
      createdAt.setDate(createdAt.getDate() - randomDays);

      dummyLeads.push({
        name: `${firstName} ${lastName} ${i}`,
        email: `${firstName.toLowerCase()}.${lastName.toLowerCase()}.${i}@example.com`,
        companyName: companies[Math.floor(Math.random() * companies.length)],
        assignedTo: users[Math.floor(Math.random() * users.length)],
        source: sources[Math.floor(Math.random() * sources.length)],
        status: statuses[Math.floor(Math.random() * statuses.length)],
        dealValue: Math.floor(Math.random() * 4500) + 500,
        notes: `Interested in ${['Cloud services', 'Consultancy', 'Managed support', 'Security audit'][Math.floor(Math.random() * 4)]}. Folow up required.`,
        createdAt: createdAt
      });
    }

    await Lead.insertMany(dummyLeads);
    console.log('✅ Successfully refreshed 100 dummy leads with expanded columns!');

    process.exit(0);
  } catch (err) {
    console.error('❌ Error seeding leads:', err.message);
    process.exit(1);
  }
};

seedLeads();
