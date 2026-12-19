# Local text chat

Run these commands in PowerShell from this folder with Node.js 24. Skip the installation and download if they are already complete.

```powershell
npm ci --ignore-scripts
New-Item -ItemType Directory -Force models
curl.exe -fL "https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/main/qwen2.5-1.5b-instruct-q4_k_m.gguf" -o models/qwen.gguf
if ((Get-FileHash models/qwen.gguf).Hash -ne '6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e') { throw 'Model checksum mismatch' }
```

Launch the preview with the following commands.

```powershell
$env:HOST='127.0.0.1'
$env:PORT='3187'
npm start
```

Open http://127.0.0.1:3187 and keep Live Search off for local chat. Run `node --test chat.test.js` in a second terminal with the server running and idle. The tests generate real replies.

Ordinary text chat uses Qwen2.5 1.5B Instruct on the CPU, one request at a time. It receives up to 16 previous messages from the current thread within a 4096-token context. Replies are capped at 1024 tokens. The browser retains thread history. The first request loads model weights.

With no model file, ordinary chat requires GEMINI_API_KEY or GOOGLE_API_KEY in the server environment. This sends the conversation to Gemini. Existing search, screen and SDK paths use their own handlers and can contact external services. Keep keys out of browser code.
