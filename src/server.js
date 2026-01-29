/**
 * Twilio Real-time Transcription Server
 * 
 * This server handles:
 * 1. TwiML webhooks for incoming/outgoing calls
 * 2. WebSocket server for Twilio Media Streams
 * 3. Real-time transcription via Deepgram
 * 4. TTS responses via ElevenLabs
 * 5. Transcript storage and callbacks
 */

import 'dotenv/config';
import express from 'express';
import { WebSocketServer } from 'ws';
import http from 'http';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { mkdir } from 'fs/promises';

import { handleMediaStream } from './handlers/mediaStreamHandler.js';
import { CallSessionManager } from './services/callSessionManager.js';
import { TranscriptStore } from './services/transcriptStore.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Configuration
const PORT = process.env.PORT || 3000;
const WS_PORT = process.env.WS_PORT || 8080;
const PUBLIC_URL = process.env.PUBLIC_URL || `http://localhost:${PORT}`;

// Initialize services
const transcriptStore = new TranscriptStore(process.env.TRANSCRIPT_DIR || './transcripts');
const sessionManager = new CallSessionManager(transcriptStore);

// Create Express app
const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({ 
    status: 'ok', 
    timestamp: new Date().toISOString(),
    activeSessions: sessionManager.getActiveSessionCount()
  });
});

/**
 * TwiML webhook for incoming calls
 * This returns TwiML that initiates a bidirectional Media Stream
 */
app.post('/voice/incoming', (req, res) => {
  const callSid = req.body.CallSid;
  const from = req.body.From;
  const to = req.body.To;
  
  console.log(`📞 Incoming call: ${callSid} from ${from} to ${to}`);
  
  // Determine WebSocket URL
  const wsUrl = PUBLIC_URL.replace(/^http/, 'ws') + '/media-stream';
  
  // Return TwiML with bidirectional stream
  const twiml = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Connect>
    <Stream url="${wsUrl}">
      <Parameter name="callSid" value="${callSid}" />
      <Parameter name="direction" value="incoming" />
      <Parameter name="from" value="${from}" />
      <Parameter name="to" value="${to}" />
    </Stream>
  </Connect>
</Response>`;

  res.type('text/xml');
  res.send(twiml);
});

/**
 * TwiML webhook for outgoing calls (when we initiate the call)
 */
app.post('/voice/outgoing', (req, res) => {
  const callSid = req.body.CallSid;
  const to = req.body.To;
  
  console.log(`📱 Outgoing call connected: ${callSid} to ${to}`);
  
  const wsUrl = PUBLIC_URL.replace(/^http/, 'ws') + '/media-stream';
  
  const twiml = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Connect>
    <Stream url="${wsUrl}">
      <Parameter name="callSid" value="${callSid}" />
      <Parameter name="direction" value="outgoing" />
      <Parameter name="to" value="${to}" />
    </Stream>
  </Connect>
</Response>`;

  res.type('text/xml');
  res.send(twiml);
});

/**
 * Status callback for call events
 */
app.post('/voice/status', async (req, res) => {
  const { CallSid, CallStatus, CallDuration } = req.body;
  
  console.log(`📊 Call status update: ${CallSid} -> ${CallStatus}`);
  
  if (CallStatus === 'completed' || CallStatus === 'failed' || CallStatus === 'busy' || CallStatus === 'no-answer') {
    // Call ended - finalize transcript
    const transcript = await sessionManager.finalizeSession(CallSid);
    
    if (transcript) {
      console.log(`📝 Final transcript saved for ${CallSid}`);
      
      // If callback URL is configured, notify Clawdbot
      if (process.env.CLAWDBOT_CALLBACK_URL) {
        try {
          await fetch(process.env.CLAWDBOT_CALLBACK_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              callSid: CallSid,
              status: CallStatus,
              duration: CallDuration,
              transcript
            })
          });
        } catch (err) {
          console.error('Failed to notify Clawdbot:', err.message);
        }
      }
    }
  }
  
  res.sendStatus(200);
});

/**
 * Get transcript for a specific call
 */
app.get('/transcript/:callSid', async (req, res) => {
  try {
    const transcript = await transcriptStore.get(req.params.callSid);
    if (transcript) {
      res.json(transcript);
    } else {
      res.status(404).json({ error: 'Transcript not found' });
    }
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * List all transcripts
 */
app.get('/transcripts', async (req, res) => {
  try {
    const transcripts = await transcriptStore.list();
    res.json(transcripts);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * Inject a response into an active call
 * Used by Clawdbot to send responses during the conversation
 */
app.post('/call/:callSid/respond', async (req, res) => {
  const { callSid } = req.params;
  const { text, interrupt } = req.body;
  
  if (!text) {
    return res.status(400).json({ error: 'text is required' });
  }
  
  const session = sessionManager.getSession(callSid);
  if (!session) {
    return res.status(404).json({ error: 'Call session not found' });
  }
  
  try {
    await session.speakResponse(text, interrupt);
    res.json({ success: true, message: 'Response queued' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * Get active call sessions
 */
app.get('/calls/active', (req, res) => {
  const sessions = sessionManager.getActiveSessions();
  res.json(sessions);
});

// Create HTTP server for Express
const httpServer = http.createServer(app);

// Create WebSocket server
const wss = new WebSocketServer({ server: httpServer, path: '/media-stream' });

wss.on('connection', (ws, req) => {
  console.log('🔌 New WebSocket connection');
  handleMediaStream(ws, sessionManager);
});

// Ensure transcript directory exists
await mkdir(process.env.TRANSCRIPT_DIR || './transcripts', { recursive: true });

// Start server
httpServer.listen(PORT, () => {
  console.log(`
╔════════════════════════════════════════════════════════════╗
║     Twilio Real-time Transcription Server                  ║
╠════════════════════════════════════════════════════════════╣
║  HTTP Server:     http://localhost:${PORT}                    ║
║  WebSocket:       ws://localhost:${PORT}/media-stream         ║
║  Public URL:      ${PUBLIC_URL.padEnd(36)}  ║
╠════════════════════════════════════════════════════════════╣
║  Endpoints:                                                ║
║    POST /voice/incoming   - TwiML for incoming calls       ║
║    POST /voice/outgoing   - TwiML for outgoing calls       ║
║    POST /voice/status     - Call status webhook            ║
║    POST /call/:sid/respond - Inject response into call     ║
║    GET  /transcript/:sid   - Get call transcript           ║
║    GET  /transcripts       - List all transcripts          ║
║    GET  /calls/active      - List active calls             ║
║    GET  /health            - Health check                  ║
╚════════════════════════════════════════════════════════════╝
  `);
});
