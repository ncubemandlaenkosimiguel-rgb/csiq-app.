#!/bin/bash

echo "--------------------------------------------------"
echo " Starting Construction Site IQ Enterprise Platform"
echo "--------------------------------------------------"

cd ~/csiq-app

# 1. Install missing core packages automatically
if [ ! -d "node_modules" ]; then
    echo "[!] Dependencies missing. Installing npm packages..."
    npm install express cors dotenv
fi

# 2. Verify environment settings
if [ ! -f ".env" ]; then
    echo "[!] Creating default local .env file..."
    cat << 'ENV' > .env
PORT=4000
JWT_SECRET="enterprise_super_secret_key_2026"
ENV
fi

# 3. Terminate any stale server processes on Port 4000
fuser -k 4000/tcp > /dev/null 2>&1

# 4. Launch backend platform
echo "[✓] Environment verified."
echo "[🚀] Launching API Server on http://localhost:4000"
echo "--------------------------------------------------"

node server.js
