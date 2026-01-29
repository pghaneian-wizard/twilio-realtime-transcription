# Twilio Real-time Voice Transcription

Real-time voice call transcription system for Clawdbot/Twilio integration with Deepgram STT and ElevenLabs TTS.

## Features

- **Real-time Transcription**: Live speech-to-text using Deepgram's Nova-2 model (optimized for phone calls)
- **Bidirectional Audio**: Send TTS responses back to callers via ElevenLabs
- **Transcript Storage**: Automatic storage of full conversation transcripts
- **Live Interaction**: API endpoints to inject responses into active calls
- **Clawdbot Integration**: Webhook callbacks for transcript delivery

## Architecture

```
┌─────────────┐     ┌─────────────────────┐     ┌───────────┐
│  Phone      │────▶│   Twilio            │────▶│  This     │
│  Call       │     │   Media Streams     │     │  Server   │
└─────────────┘     └─────────────────────┘     └─────┬─────┘
                                                      │
                         ┌────────────────────────────┼────────────────────────────┐
                         │                            │                            │
                         ▼                            ▼                            ▼
                  ┌─────────────┐             ┌─────────────┐             ┌─────────────┐
                  │  Deepgram   │             │  Eleven     │             │  Transcript │
                  │  (STT)      │             │  Labs (TTS) │             │  Storage    │
                  └─────────────┘             └─────────────┘             └─────────────┘
```

## Quick Start

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment

```bash
cp .env.example .env
# Edit .env with your API keys
```

Required environment variables:
- `DEEPGRAM_API_KEY` - Get from [Deepgram Console](https://console.deepgram.com)
- `ELEVENLABS_API_KEY` - Get from [ElevenLabs](https://elevenlabs.io)

Optional:
- `ELEVENLABS_VOICE_ID` - Voice to use (default: Sarah)
- `PUBLIC_URL` - Your public URL for Twilio webhooks
- `CLAWDBOT_CALLBACK_URL` - Webhook for transcript delivery

### 3. Start the Server

```bash
npm start
# or for development with auto-reload:
npm run dev
```

### 4. Expose with ngrok (for local testing)

```bash
ngrok http 3000
# Note your https://xxx.ngrok.io URL
```

### 5. Configure Twilio

In your Twilio Console:

1. Go to **Phone Numbers** → Select your number
2. Under **Voice & Fax**, set:
   - **A CALL COMES IN**: Webhook → `https://your-url.ngrok.io/voice/incoming`
   - **STATUS CALLBACK URL**: `https://your-url.ngrok.io/voice/status`

Or use TwiML Bins / Twilio Functions to return TwiML that points to your server.

## API Endpoints

### TwiML Webhooks (for Twilio)

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/voice/incoming` | POST | TwiML for incoming calls |
| `/voice/outgoing` | POST | TwiML for outgoing calls |
| `/voice/status` | POST | Call status webhook |

### Call Management

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/calls/active` | GET | List all active calls |
| `/call/:callSid/respond` | POST | Inject a response into an active call |

**Example: Inject response**
```bash
curl -X POST http://localhost:3000/call/CA123.../respond \
  -H "Content-Type: application/json" \
  -d '{"text": "Hello, how can I help you?", "interrupt": true}'
```

### Transcripts

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/transcripts` | GET | List all transcripts |
| `/transcript/:callSid` | GET | Get specific transcript |

**Example: Get transcript**
```bash
curl http://localhost:3000/transcript/CA123...
```

**Response:**
```json
{
  "callSid": "CA123...",
  "direction": "incoming",
  "from": "+1234567890",
  "to": "+0987654321",
  "startTime": "2024-01-29T22:30:00.000Z",
  "endTime": "2024-01-29T22:35:00.000Z",
  "duration": 300,
  "entries": [
    {
      "timestamp": "2024-01-29T22:30:05.000Z",
      "speaker": "caller",
      "text": "Hello, I need help with my account."
    },
    {
      "timestamp": "2024-01-29T22:30:08.000Z",
      "speaker": "assistant",
      "text": "Hi! I'd be happy to help with your account. What seems to be the issue?"
    }
  ]
}
```

### Health Check

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/health` | GET | Server health status |

## Clawdbot Integration

The server can notify Clawdbot when calls complete by sending transcripts to a configured webhook.

Set `CLAWDBOT_CALLBACK_URL` in your `.env`:
```
CLAWDBOT_CALLBACK_URL=http://localhost:3001/voice-transcript
```

When a call ends, the server POSTs:
```json
{
  "callSid": "CA123...",
  "status": "completed",
  "duration": "300",
  "transcript": { ... full transcript object ... }
}
```

### Real-time Interaction During Calls

To have Clawdbot respond dynamically during calls:

1. Set up a webhook to receive real-time transcripts (optional - requires additional code)
2. Use the `/call/:callSid/respond` endpoint to inject responses

Example flow:
1. Call comes in → Server transcribes caller speech
2. Your AI processes the transcript
3. POST response to `/call/:callSid/respond`
4. Response is spoken to caller via ElevenLabs TTS

## Audio Format Details

- **Twilio → Server**: mulaw 8kHz (base64 encoded in WebSocket messages)
- **Server → Deepgram**: mulaw 8kHz (raw binary)
- **ElevenLabs → Server**: PCM 8kHz 16-bit
- **Server → Twilio**: mulaw 8kHz (base64 encoded)

The server handles all conversions automatically.

## Making Outgoing Calls

To initiate outgoing calls, use the Twilio API:

```javascript
const twilio = require('twilio');
const client = twilio(accountSid, authToken);

const call = await client.calls.create({
  url: 'https://your-url.ngrok.io/voice/outgoing',
  to: '+1234567890',
  from: '+0987654321', // Your Twilio number
  statusCallback: 'https://your-url.ngrok.io/voice/status'
});
```

## Production Deployment

### 1. Use a process manager
```bash
npm install -g pm2
pm2 start src/server.js --name twilio-transcription
```

### 2. Set up HTTPS
Use a reverse proxy (nginx, Caddy) with SSL termination.

### 3. Configure firewall
Allow inbound TCP 443 from Twilio IPs.

### 4. Environment variables
Set all required env vars in your production environment.

### 5. Monitoring
Check `/health` endpoint for status and active session count.

## Troubleshooting

### No audio being transcribed
- Check `DEEPGRAM_API_KEY` is valid
- Verify Twilio is connecting to your WebSocket URL
- Check server logs for connection errors

### TTS not working
- Check `ELEVENLABS_API_KEY` is valid
- Verify voice ID exists
- Check ElevenLabs quota

### Twilio not connecting
- Ensure your server is publicly accessible
- Check ngrok/tunnel is running
- Verify TwiML URLs in Twilio Console

### WebSocket disconnecting
- Check for firewall issues
- Ensure server has enough resources
- Check for Twilio rate limits

## License

MIT

## Contributing

Pull requests welcome! Please ensure code follows the existing style.
