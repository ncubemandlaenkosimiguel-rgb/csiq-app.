const express = require('express');
const cors = require('cors');
const { Pool } = require('pg');
require('dotenv').config();

const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cors());

// --- CLOUD POSTGRESQL CONNECTION ---
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

// Auto-Initialize Database Schema
async function initDB() {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS tenants (
        id VARCHAR(50) PRIMARY KEY,
        name VARCHAR(100) NOT NULL,
        tier VARCHAR(20) DEFAULT 'STARTER',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS projects (
        id VARCHAR(50) PRIMARY KEY,
        tenant_id VARCHAR(50) REFERENCES tenants(id),
        name VARCHAR(100) NOT NULL,
        location VARCHAR(100),
        budget NUMERIC(12, 2) DEFAULT 0,
        status VARCHAR(20) DEFAULT 'ACTIVE'
      );

      CREATE TABLE IF NOT EXISTS daily_logs (
        id VARCHAR(50) PRIMARY KEY,
        project_id VARCHAR(50) REFERENCES projects(id),
        summary TEXT NOT NULL,
        workers INT DEFAULT 0,
        log_date VARCHAR(20)
      );

      CREATE TABLE IF NOT EXISTS materials (
        id VARCHAR(50) PRIMARY KEY,
        project_id VARCHAR(50) REFERENCES projects(id),
        item_name VARCHAR(100) NOT NULL,
        quantity NUMERIC(10, 2) DEFAULT 0,
        unit VARCHAR(20),
        cost_per_unit NUMERIC(10, 2) DEFAULT 0,
        total_cost NUMERIC(12, 2) DEFAULT 0
      );
    `);
    console.log('[✓] Neon PostgreSQL Cloud Schema Initialized!');
  } catch (err) {
    console.error('[!] Database connection error:', err.message);
  }
}
initDB();

// 1. TENANT REGISTRATION
app.post('/api/v1/tenants/register', async (req, res) => {
  const { companyName, adminEmail, tier } = req.body;
  if (!companyName || !adminEmail) return res.status(400).send('Missing company name or email');

  try {
    const id = 'tenant_' + Date.now();
    await pool.query('INSERT INTO tenants (id, name, tier) VALUES ($1, $2, $3)', [id, companyName, tier || 'STARTER']);
    res.redirect('/');
  } catch (err) {
    res.status(500).send('Error saving tenant: ' + err.message);
  }
});

// 2. PROJECT LAUNCH
app.post('/api/v1/projects', async (req, res) => {
  const { tenantId, name, location, budget } = req.body;
  if (!name) return res.status(400).send('Project name is required');

  try {
    const id = 'proj_' + Date.now();
    await pool.query(
      'INSERT INTO projects (id, tenant_id, name, location, budget) VALUES ($1, $2, $3, $4, $5)',
      [id, tenantId, name, location || 'Main Site', parseFloat(budget) || 0]
    );
    res.redirect('/');
  } catch (err) {
    res.status(500).send('Error launching project: ' + err.message);
  }
});

// 3. DAILY LOGS
app.post('/api/v1/daily-logs', async (req, res) => {
  const { projectId, summary, workersOnSite } = req.body;
  if (!projectId || !summary) return res.status(400).send('Project and summary required');

  try {
    const id = 'log_' + Date.now();
    const date = new Date().toLocaleDateString('en-GB');
    await pool.query(
      'INSERT INTO daily_logs (id, project_id, summary, workers, log_date) VALUES ($1, $2, $3, $4, $5)',
      [id, projectId, summary, parseInt(workersOnSite) || 0, date]
    );
    res.redirect('/');
  } catch (err) {
    res.status(500).send('Error saving log: ' + err.message);
  }
});

// 4. MATERIAL INVENTORY
app.post('/api/v1/materials', async (req, res) => {
  const { projectId, itemName, quantity, unit, costPerUnit } = req.body;
  if (!projectId || !itemName) return res.status(400).send('Project and item name required');

  try {
    const id = 'mat_' + Date.now();
    const qty = parseFloat(quantity) || 0;
    const cpu = parseFloat(costPerUnit) || 0;
    const total = qty * cpu;

    await pool.query(
      'INSERT INTO materials (id, project_id, item_name, quantity, unit, cost_per_unit, total_cost) VALUES ($1, $2, $3, $4, $5, $6, $7)',
      [id, projectId, itemName, qty, unit || 'units', cpu, total]
    );
    res.redirect('/');
  } catch (err) {
    res.status(500).send('Error saving material: ' + err.message);
  }
});

// 5. UNIFIED FRONTEND DASHBOARD
app.get('/', async (req, res) => {
  try {
    const tenantsRes = await pool.query('SELECT * FROM tenants ORDER BY created_at DESC');
    const projectsRes = await pool.query('SELECT * FROM projects');
    const logsRes = await pool.query('SELECT * FROM daily_logs');
    const materialsRes = await pool.query('SELECT * FROM materials');

    const tenants = tenantsRes.rows;
    const projects = projectsRes.rows;
    const dailyLogs = logsRes.rows;
    const materialStock = materialsRes.rows;

    const tenantOptions = tenants.map(t => `<option value="${t.id}">${t.name} (${t.tier})</option>`).join('');
    const projectOptions = projects.map(p => `<option value="${p.id}">${p.name} (${p.location})</option>`).join('');

    const unifiedProjectCards = projects.map(p => {
      const logs = dailyLogs.filter(l => l.project_id === p.id);
      const materials = materialStock.filter(m => m.project_id === p.id);
      const totalMatSpent = materials.reduce((sum, m) => sum + parseFloat(m.total_cost || 0), 0);

      // Dynamic AI Calculation
      let delayProb = Math.min(25 + (logs.length * 10) + (totalMatSpent > 5000 ? 25 : 0), 92);
      const riskLevel = delayProb > 60 ? 'HIGH' : delayProb > 40 ? 'MEDIUM' : 'LOW';
      const badgeColor = riskLevel === 'HIGH' ? '#EF4444' : riskLevel === 'MEDIUM' ? '#F59E0B' : '#10B981';

      const logsList = logs.map(l => `
        <div style="background: #111827; padding: 8px; border-radius: 4px; margin-top: 6px; font-size: 12px;">
          <span style="color: #F59E0B; font-weight: bold;">[${l.log_date}]</span> ${l.summary} (${l.workers} workers)
        </div>
      `).join('');

      const materialsList = materials.map(m => `
        <div style="background: #111827; padding: 8px; border-radius: 4px; margin-top: 6px; font-size: 12px; display: flex; justify-content: space-between;">
          <span>${m.item_name}: ${m.quantity} ${m.unit}</span>
          <span style="color: #34D399; font-weight: bold;">$${parseFloat(m.total_cost).toLocaleString()}</span>
        </div>
      `).join('');

      return `
        <div style="background: #1F2937; border-radius: 8px; padding: 16px; margin-bottom: 16px; border-left: 5px solid ${badgeColor};">
          <div style="display: flex; justify-content: space-between; align-items: center;">
            <h3 style="margin: 0; color: #F9FAFB; font-size: 16px;">${p.name}</h3>
            <span style="background: ${badgeColor}; color: white; padding: 2px 8px; border-radius: 4px; font-size: 10px; font-weight: bold;">
              ${riskLevel} RISK
            </span>
          </div>
          <p style="color: #9CA3AF; margin: 4px 0 12px 0; font-size: 12px;">Location: ${p.location} | Budget: $${parseFloat(p.budget).toLocaleString()}</p>

          <div style="background: #111827; padding: 10px; border-radius: 6px; font-size: 12px; margin-bottom: 12px; border: 1px solid #374151;">
            <p style="color: #6EE7B7; margin: 0 0 4px 0;"><strong>🤖 AI Cloud Risk & Delay Intelligence:</strong></p>
            <p style="color: #D1D5DB; margin: 0;">Delay Probability: <strong>${delayProb}%</strong></p>
            <p style="color: #9CA3AF; margin: 4px 0 0 0;">Synced to Neon Cloud Ledger. Dynamic risk recalculated from live logs.</p>
          </div>

          <p style="color: #F3F4F6; margin: 8px 0 4px 0; font-size: 12px; font-weight: bold;">📋 Daily Site Logs (${logs.length}):</p>
          ${logsList || '<p style="color: #6B7280; font-size: 11px; margin: 0;">No logs submitted yet.</p>'}

          <p style="color: #F3F4F6; margin: 12px 0 4px 0; font-size: 12px; font-weight: bold;">📦 Material Inventory (${materials.length}):</p>
          ${materialsList || '<p style="color: #6B7280; font-size: 11px; margin: 0;">No material stock added yet.</p>'}
        </div>
      `;
    }).join('');

    res.send(`
      <!DOCTYPE html>
      <html>
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Construction Site IQ - Cloud Active</title>
        <style>
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #111827; color: white; margin: 0; padding: 16px; }
          h1 { color: #F59E0B; font-size: 20px; text-align: center; margin-bottom: 4px; }
          .sub { color: #10B981; font-size: 12px; text-align: center; margin-bottom: 20px; font-weight: bold; }
          .card { background: #1F2937; padding: 16px; border-radius: 8px; margin-bottom: 16px; border: 1px solid #374151; }
          label { font-size: 11px; color: #9CA3AF; display: block; margin-bottom: 4px; font-weight: bold; }
          input, select { width: 100%; padding: 10px; border-radius: 6px; border: 1px solid #374151; background: #111827; color: white; margin-bottom: 10px; box-sizing: border-box; font-size: 13px; }
          button { width: 100%; background: #2563EB; color: white; border: none; padding: 11px; border-radius: 6px; font-weight: bold; cursor: pointer; font-size: 13px; }
          .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
          .db-badge { background: #059669; color: white; text-align: center; font-size: 10px; padding: 4px; border-radius: 4px; margin-bottom: 12px; font-weight: bold; }
        </style>
      </head>
      <body>
        <h1>Construction Site IQ</h1>
        <div class="sub">Unified Enterprise Platform</div>
        <div class="db-badge">⚡ NEON POSTGRESQL CLOUD DATABASE ACTIVE</div>

        <div class="card">
          <h2 style="font-size: 14px; margin-top: 0; color: #38BDF8;">1. Company Tenant Onboarding</h2>
          <form action="/api/v1/tenants/register" method="POST">
            <label>Company Name</label>
            <input type="text" name="companyName" placeholder="e.g. Apex Construction Ltd" required>
            <label>Admin Email</label>
            <input type="email" name="adminEmail" placeholder="admin@apex.com" required>
            <button type="submit">Onboard Company</button>
          </form>
        </div>

        <div class="card">
          <h2 style="font-size: 14px; margin-top: 0; color: #F59E0B;">2. Create Site Project</h2>
          <form action="/api/v1/projects" method="POST">
            <label>Select Company Tenant</label>
            <select name="tenantId">${tenantOptions || '<option value="">Register tenant above first</option>'}</select>
            <label>Site / Project Name</label>
            <input type="text" name="name" placeholder="e.g. Madokero House Construction" required>
            <div class="grid-2">
              <div>
                <label>Location</label>
                <input type="text" name="location" placeholder="e.g. Madokero" required>
              </div>
              <div>
                <label>Budget ($)</label>
                <input type="number" name="budget" placeholder="450000" required>
              </div>
            </div>
            <button type="submit" style="background: #D97706;">Add Construction Site</button>
          </form>
        </div>

        <div class="card">
          <h2 style="font-size: 14px; margin-top: 0; color: #10B981;">3. Daily Site Log Entry</h2>
          <form action="/api/v1/daily-logs" method="POST">
            <label>Select Active Site</label>
            <select name="projectId">${projectOptions || '<option value="">Add a site project above first</option>'}</select>
            <label>Daily Activity Summary</label>
            <input type="text" name="summary" placeholder="e.g. Foundation poured, slab completed" required>
            <label>Workers on Site</label>
            <input type="number" name="workersOnSite" placeholder="12" required>
            <button type="submit" style="background: #059669;">Submit Daily Log</button>
          </form>
        </div>

        <div class="card">
          <h2 style="font-size: 14px; margin-top: 0; color: #A855F7;">4. Add Material Inventory</h2>
          <form action="/api/v1/materials" method="POST">
            <label>Select Active Site</label>
            <select name="projectId">${projectOptions || '<option value="">Add a site project above first</option>'}</select>
            <label>Material Name</label>
            <input type="text" name="itemName" placeholder="e.g. Portland Cement 42.5N" required>
            <div class="grid-2">
              <div>
                <label>Quantity</label>
                <input type="number" name="quantity" placeholder="100" required>
              </div>
              <div>
                <label>Unit</label>
                <input type="text" name="unit" placeholder="bags" required>
              </div>
            </div>
            <label>Cost per Unit ($)</label>
            <input type="number" step="0.01" name="costPerUnit" placeholder="12.50" required>
            <button type="submit" style="background: #7C3AED;">Add Material Stock</button>
          </form>
        </div>

        <h2 style="font-size: 15px; margin: 20px 0 10px 0; color: #F9FAFB;">Cloud Operations & Dynamic AI Analytics</h2>
        ${unifiedProjectCards || '<p style="color: #6B7280; font-size: 13px; text-align: center;">No active sites recorded in Cloud DB yet.</p>'}
      </body>
      </html>
    `);
  } catch (err) {
    res.status(500).send('Database Error: ' + err.message);
  }
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => {
  console.log(`Construction Site IQ Cloud Platform running on http://localhost:${PORT}`);
});
