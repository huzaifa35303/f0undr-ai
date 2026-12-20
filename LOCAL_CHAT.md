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

## Self-hosted service

Ordinary chat performs inference in the Node process. No third-party AI key is used. If the model is unavailable, chat returns an error. Existing search, screen and SDK features have separate handlers that can contact external services.

Use an always-on CPU host with a supported Node 24 native runtime. Start with 4 GB RAM for a single worker and measure load before accepting traffic. The local test process used about 1.8 GB after generation. Keep the GGUF on persistent read-only storage outside the public directory.

1. Install with npm ci --omit=dev --ignore-scripts on the target machine. Keep optional native packages enabled.
2. Set F0UNDR_MODEL_PATH to the absolute path of the mounted GGUF. The default model and checksum are the ones above.
3. For different trusted, compatible chat weights, set F0UNDR_MODEL_SHA256 to the expected SHA-256 from the model publisher and F0UNDR_MODEL_NAME to its accurate name and origin. Validate the chat template and output before rollout.
4. Run npm run start:self-hosted under a process supervisor. The process verifies the file and loads the model before listening. It defaults to loopback port 3000 and honors HOST and PORT. Keep the listener private.
5. Put an HTTPS reverse proxy on the same host. Allow only the public UI assets and POST /api/chat for ordinary chat. Restrict request sizes and rates, overwrite forwarded IP headers, disable response buffering for streamed replies, and deny key-management and unrelated routes. Keep the process private until access controls are verified.
6. Test the root page and a two-turn conversation on the private listener before routing traffic. The live test suite assumes the default Qwen weights and port 3187.

The current weights are from Qwen. Supplying a new name does not train a model. Keep any replacement weights out of Git and check their licensing before use.

## f0undr v1 identity adapter

The local file models/f0undr-v1.gguf contains 83,968 trained parameters. It is a rank-8 LoRA on the feed-forward down projection of the final Qwen2.5 1.5B layer. The original model is unchanged. The server verifies the adapter checksum when loading that base model. Set F0UNDR_ADAPTER=off before launch to disable it. Without the file, the app uses the base model. Only the released f0undr v1 adapter is included in Git. Download the Qwen base model separately using the instructions above.

The adapter runs on a narrow set of standalone English identity questions. Creator questions use a standardized prompt and identity generation uses a fresh context to avoid mixing user details with product identity. Ordinary conversation uses the original model and thread history. Version and underlying model information come from server metadata.

Training used 24 original examples, no customer records or chat history. Eight separate prompts guided checkpoint selection, so the results are development checks and do not establish broad accuracy. Step 25 produced useful name and creator answers. Applied globally, it also answered 6 times 7 incorrectly. This is why the adapter is restricted to identity questions.

To reproduce from the project root, use Python 3.11 with training/requirements.txt installed in an isolated environment. Run the following commands in order with the verified base model present.

```text
node training/examples.mjs
python training/features.py
python training/train.py
node training/compare.mjs base 10 25 50 80
```

The trainer extracts frozen activations from the specific quantized Qwen checkpoint, then fits the final-layer adapter using a reduced vocabulary loss. Checkpoints are written under models. Review generated answers before replacing the active file, update the pinned adapter checksum in lib/chat.js after verifying the new weights, and restart the local server. Do not load untrusted intermediate training files.
