/**
 * Media Stream Handler
 * 
 * Handles the bidirectional WebSocket connection from Twilio Media Streams.
 * Coordinates between Twilio audio, Deepgram transcription, and ElevenLabs TTS.
 */

import { CallSession } from '../services/callSession.js';

/**
 * Handle a new Twilio Media Stream WebSocket connection
 */
export function handleMediaStream(ws, sessionManager) {
  let session = null;
  let streamSid = null;
  let callSid = null;
  
  ws.on('message', async (message) => {
    try {
      const data = JSON.parse(message.toString());
      
      switch (data.event) {
        case 'connected':
          console.log('📡 Twilio Media Stream connected');
          console.log(`   Protocol: ${data.protocol} v${data.version}`);
          break;
          
        case 'start':
          // Stream started - initialize the call session
          streamSid = data.streamSid;
          callSid = data.start.callSid;
          
          const customParams = data.start.customParameters || {};
          const mediaFormat = data.start.mediaFormat;
          
          console.log(`🎙️ Stream started: ${streamSid}`);
          console.log(`   Call SID: ${callSid}`);
          console.log(`   Direction: ${customParams.direction || 'unknown'}`);
          console.log(`   Audio format: ${mediaFormat.encoding} @ ${mediaFormat.sampleRate}Hz`);
          
          // Create a new call session
          session = new CallSession({
            callSid,
            streamSid,
            ws,
            direction: customParams.direction,
            from: customParams.from,
            to: customParams.to
          });
          
          // Register with session manager
          sessionManager.addSession(callSid, session);
          
          // Start the session (connects to Deepgram, etc.)
          await session.start();
          break;
          
        case 'media':
          // Received audio from Twilio
          if (session) {
            // Forward to Deepgram for transcription
            session.handleInboundAudio(data.media.payload);
          }
          break;
          
        case 'dtmf':
          // User pressed a key
          if (session) {
            console.log(`🔢 DTMF received: ${data.dtmf.digit}`);
            session.handleDTMF(data.dtmf.digit);
          }
          break;
          
        case 'mark':
          // Audio playback completed
          if (session) {
            session.handleMarkEvent(data.mark.name);
          }
          break;
          
        case 'stop':
          // Stream stopped
          console.log(`🛑 Stream stopped: ${streamSid}`);
          if (session) {
            await session.stop();
            sessionManager.removeSession(callSid);
          }
          break;
          
        default:
          console.log(`❓ Unknown event: ${data.event}`);
      }
    } catch (err) {
      console.error('Error processing Twilio message:', err);
    }
  });
  
  ws.on('close', async () => {
    console.log(`🔌 WebSocket closed for stream: ${streamSid}`);
    if (session) {
      await session.stop();
      sessionManager.removeSession(callSid);
    }
  });
  
  ws.on('error', (err) => {
    console.error(`WebSocket error for stream ${streamSid}:`, err);
  });
}
