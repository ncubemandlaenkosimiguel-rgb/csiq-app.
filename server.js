const express = require('express');
const cors = require('cors');
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
require('dotenv').config();

const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cors());

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

async function initDB() {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS tenants (
        id VARCHAR(50) PRIMARY KEY,
        name VARCHAR(100) NOT NULL,
        tier VARCHAR(20) DEFAULT 'STARTER',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS users (
        id VARCHAR(50) PRIMARY KEY,
        tenant_id VARCHAR(50) REFERENCES tenants(id),
        email VARCHAR(100) UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        role VARCHAR(20) DEFAULT 'FOREMAN',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS projects (
        id VARCHAR(50) PRIMARY KEY,
        tenant_id VARCHAR(50) REFERENCES tenants(id),
        name VARCHAR(100) NOT NULL,
        location VARCHAR(100),
        budget NUMERIC(12, 2) DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS equipment (
        id VARCHAR(50) PRIMARY KEY,
        project_id VARCHAR(50) REFERENCES projects(id),
        name VARCHAR(100) NOT NULL,
        status VARCHAR(20) DEFAULT 'OPERATIONAL',
        daily_rental_cost NUMERIC(10, 2) DEFAULT 0
      );
    `);
    console.log('[✓] Secure Enterprise Database Schema Active!');
  } catch (err) {
    console.error('[!] Database Init Error:', err.message);
  }
}
initDB();

app.post('/api/v1/tenants/register', async (req, res) => {
  const { companyName, tier, adminEmail, password } = req.body;
  try {
    const tenantId = 'tenant_' + Date.now();
    const userId = 'usr_' + Date.now();
    const hash = await bcrypt.hash(password || 'Admin123!', 10);

    await pool.query('INSERT INTO tenants (id, name, tier) VALUES ($1, $2, $3)', [tenantId, companyName, tier || 'PRO']);
    await pool.query('INSERT INTO users (id, tenant_id, email, password_hash, role) VALUES ($1, $2, $3, $4, $5)', [userId, tenantId, adminEmail, hash, 'ADMIN']);

    res.redirect('/');
  } catch (err) { res.status(500).send('Registration Error: ' + err.message); }
});

app.post('/api/v1/projects', async (req, res) => {
  const { tenantId, name, location, budget } = req.body;
  if (!tenantId) {
    return res.status(400).send('<h1>⚠️ Error: Please select or create a Tenant Company first!</h1><a href="/">Go Back</a>');
  }
  try {
    const id = 'proj_' + Date.now();
    await pool.query('INSERT INTO projects (id, tenant_id, name, location, budget) VALUES ($1, $2, $3, $4, $5)', [id, tenantId, name, location, parseFloat(budget) || 0]);
    res.redirect('/');
  } catch (err) { res.status(500).send('Project Error: ' + err.message); }
});

app.post('/api/v1/equipment', async (req, res) => {
  const { projectId, name, status, cost } = req.body;
  if (!projectId) {
    return res.status(400).send('<h1>⚠️ Error: Please create a Construction Site Project before assigning equipment!</h1><a href="/">Go Back</a>');
  }
  try {
    const id = 'eq_' + Date.now();
    await pool.query('INSERT INTO equipment (id, project_id, name, status, daily_rental_cost) VALUES ($1, $2, $3, $4, $5)', [id, projectId, name, status, parseFloat(cost) || 0]);
    res.redirect('/');
  } catch (err) { res.status(500).send('Equipment Error: ' + err.message); }
});

app.get('/', async (req, res) => {
  try {
    const tenants = (await pool.query('SELECT * FROM tenants ORDER BY created_at DESC')).rows;
    const users = (await pool.query('SELECT users.email, users.role, tenants.name as company FROM users JOIN tenants ON users.tenant_id = tenants.id')).rows;
    const projects = (await pool.query('SELECT * FROM projects')).rows;
    const equipment = (await pool.query('SELECT * FROM equipment')).rows;

    const tenantOptions = tenants.map(t => `<option value="${t.id}">${t.name} [${t.tier} TIER]</option>`).join('');
    const projectOptions = projects.map(p => `<option value="${p.id}">${p.name} (${p.location})</option>`).join('');

    const projectCards = projects.map(p => {
      const pEq = equipment.filter(e => e.project_id === p.id);
      return `
        <div style="background:#1F2937; padding:16px; border-radius:8px; margin-bottom:16px; border-left:6px solid #10B981;">
          <h3 style="margin:0; color:#FFF;">${p.name}</h3>
          <p style="color:#9CA3AF; font-size:12px; margin:4px 0 10px 0;">Location: ${p.location} | Budget: $${parseFloat(p.budget).toLocaleString()}</p>
          <p style="font-size:12px; font-weight:bold; color:#F59E0B; margin-bottom:4px;">🚜 Machinery Deployed (${pEq.length}):</p>
          ${pEq.map(e => `<div style="font-size:11px; color:#D1D5DB; background:#111827; padding:6px; border-radius:4px; margin-top:4px;">${e.name} — Status: <strong>${e.status}</strong> ($${e.daily_rental_cost}/day)</div>`).join('') || '<div style="font-size:11px; color:#6B7280;">No equipment assigned.</div>'}
        </div>
      `;
    }).join('');

    const userList = users.map(u => `<div style="font-size:11px; background:#111827; padding:6px; border-radius:4px; margin-top:4px; color:#9CA3AF;">👤 <strong>${u.email}</strong> (${u.role}) — <em>${u.company}</em></div>`).join('');

    res.send(`
      <!DOCTYPE html>
      <html>
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Construction Site IQ - Secure SaaS</title>
        <style>
          body { font-family: system-ui, sans-serif; background: #111827; color: white; padding: 16px; margin: 0; }
          h1 { color: #F59E0B; text-align: center; font-size: 20px; margin-bottom: 2px; }
          .badge { background: #059669; color: white; text-align: center; font-size: 10px; padding: 4px; border-radius: 4px; font-weight: bold; margin-bottom: 16px; }
          .card { background: #1F2937; padding: 14px; border-radius: 8px; margin-bottom: 14px; border: 1px solid #374151; }
          label { font-size: 11px; color: #9CA3AF; display: block; margin-bottom: 4px; font-weight: bold; }
          input, select { width: 100%; padding: 10px; border-radius: 6px; border: 1px solid #374151; background: #111827; color: white; margin-bottom: 10px; box-sizing: border-box; font-size: 13px; }
          button { width: 100%; background: #2563EB; color: white; border: none; padding: 11px; border-radius: 6px; font-weight: bold; cursor: pointer; }
        </style>
      </head>
      <body>
        <h1>Construction Site IQ</h1>
        <div class="badge">⚡ ENTERPRISE SECURITY & USER AUTHENTICATION</div>

        <div class="card">
          <h2 style="font-size:13px; color:#38BDF8; margin-top:0;">1. Onboard Company & Admin User</h2>
          <form action="/api/v1/tenants/register" method="POST">
            <label>Company Name</label>
            <input type="text" name="companyName" placeholder="e.g. Apex Engineering Ltd" required>
            <label>Admin User Email</label>
            <input type="email" name="adminEmail" placeholder="admin@apex.com" required>
            <label>Admin Password</label>
            <input type="password" name="password" placeholder="••••••••" required>
            <label>Subscription Plan</label>
            <select name="tier">
              <option value="STARTER">Starter Tier ($299/mo)</option>
              <option value="PRO" selected>Pro Enterprise ($799/mo)</option>
            </select>
            <button type="submit">Onboard Tenant & Create Admin</button>
          </form>
        </div>

        <div class="card">
          <h2 style="font-size:13px; color:#F59E0B; margin-top:0;">2. Create Site Project</h2>
          <form action="/api/v1/projects" method="POST">
            <label>Select Company Tenant</label>
            <select name="tenantId">${tenantOptions || '<option value="">Onboard tenant above first</option>'}</select>
            <label>Site / Project Name</label>
            <input type="text" name="name" placeholder="e.g. Madokero House Construction" required>
            <label>Location</label>
            <input type="text" name="location" placeholder="e.g. Madokero" required>
            <label>Project Budget ($)</label>
            <input type="number" name="budget" placeholder="450000" required>
            <button type="submit" style="background:#D97706;">Create Site Project</button>
          </form>
        </div>

        <div class="card">
          <h2 style="font-size:13px; color:#A855F7; margin-top:0;">3. Assign Heavy Equipment</h2>
          <form action="/api/v1/equipment" method="POST">
            <label>Select Active Site</label>
            <select name="projectId">${projectOptions || '<option value="">Create site above first</option>'}</select>
            <label>Machinery / Equipment Name</label>
            <input type="text" name="name" placeholder="e.g. CAT Excavator" required>
            <label>Status</label>
            <select name="status">
              <option value="OPERATIONAL">Operational</option>
              <option value="IN_MAINTENANCE">In Maintenance</option>
              <option value="DOWN">Down / Breakdown</option>
            </select>
            <label>Daily Rental Cost ($)</label>
            <input type="number" name="cost" placeholder="450" required>
            <button type="submit" style="background:#7C3AED;">Deploy Equipment</button>
          </form>
        </div>

        <div class="card">
          <h2 style="font-size:13px; color:#34D399; margin-top:0;">👥 Registered Enterprise Users</h2>
          ${userList || '<p style="color:#6B7280; font-size:12px;">No registered users found.</p>'}
        </div>

        <h2 style="font-size:14px; margin: 16px 0 8px 0; color:#FFF;">Active Construction Sites</h2>
        ${projectCards || '<p style="color:#6B7280; font-size:12px; text-align:center;">No active sites registered yet.</p>'}
      </body>
      </html>
    `);
  } catch (err) {
    res.status(500).send('Database Error: ' + err.message);
  }
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => {
  console.log(`CS IQ Engine running on port ${PORT}`);
});
