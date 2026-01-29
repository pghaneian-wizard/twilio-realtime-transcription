/**
 * Call Session
 * 
 * Manages a single voice call session, coordinating:
 * - Real-time transcription via Deepgram
 * - TTS responses via ElevenLabs
 * - Audio streaming to/from Twilio
 * - Transcript accumulation
 */

import { DeepgramService } from './deepgramService.js';
import { ElevenLabsService } from './elevenlabsService.js';
import { audioUtils } from '../utils/audioUtils.js';
import { v4 as uuidv4 } from 'uuid';

export class CallSession {
  constructor({ callSid, streamSid, ws, direction, from, to }) {
    this.callSid = callSid;
    this.streamSid = streamSid;
    this.ws = ws;
    this.direction = direction;
    this.from = from;
    this.to = to;
    
    this.startTime = new Date();
    this.transcript = [];
    this.currentSpeaker = 'caller';
    this.isProcessingResponse = false;
    this.pendingMarks = new Map();
    
    this.deepgram = new DeepgramService();
    this.elevenlabs = new ElevenLabsService();
    
    // Event callbacks
    this.onTranscript = null;
    this.onResponse = null;
  }
  
  /**
   * Start the session - connect to Deepgram
   */
  async start() {
    console.log(`🎯 Starting session for call ${this.callSid}`);
    
    // Set up Deepgram transcription callbacks
    this.deepgram.onTranscript = (text, isFinal, speaker) => {
      this.handleTranscription(text, isFinal, speaker);
    };
    
    this.deepgram.onUtteranceEnd = () => {
      this.handleUtteranceEnd();
    };
    
    // Connect to Deepgram
    await this.deepgram.connect();
    
    console.log(`✅ Session started for call ${this.callSid}`);
  }
  
  /**
   * Stop the session - clean up resources
   */
  async stop() {
    console.log(`🛑 Stopping session for call ${this.callSid}`);
    
    await this.deepgram.disconnect();
    
    // Calculate duration
    this.endTime = new Date();
    this.duration = Math.round((this.endTime - this.startTime) / 1000);
    
    console.log(`📊 Session ended. Duration: ${this.duration}s, Transcript entries: ${this.transcript.length}`);
  }
  
  /**
   * Handle inbound audio from Twilio
   */
  handleInboundAudio(base64Audio) {
    // Forward to Deepgram for transcription
    // Twilio sends mulaw 8kHz audio, Deepgram can handle this directly
    this.deepgram.sendAudio(base64Audio);
  }
  
  /**
   * Handle transcription results from Deepgram
   */
  handleTranscription(text, isFinal, speaker) {
    if (!text || text.trim() === '') return;
    
    const entry = {
      timestamp: new Date().toISOString(),
      speaker: 'caller',
      text: text.trim(),
      isFinal
    };
    
    if (isFinal) {
      // Add to transcript
      this.transcript.push(entry);
      console.log(`📝 [${this.callSid}] Caller: "${text}"`);
      
      // Notify callback if set
      if (this.onTranscript) {
        this.onTranscript(entry);
      }
    }
  }
  
  /**
   * Handle end of utterance (speech pause)
   */
  handleUtteranceEnd() {
    // Could be used to trigger response generation
    // For now, just log
    console.log(`⏸️  [${this.callSid}] Utterance ended`);
  }
  
  /**
   * Handle DTMF input
   */
  handleDTMF(digit) {
    this.transcript.push({
      timestamp: new Date().toISOString(),
      speaker: 'caller',
      type: 'dtmf',
      digit
    });
    
    console.log(`🔢 [${this.callSid}] DTMF: ${digit}`);
  }
  
  /**
   * Handle mark event (audio playback completed)
   */
  handleMarkEvent(markName) {
    const callback = this.pendingMarks.get(markName);
    if (callback) {
      callback();
      this.pendingMarks.delete(markName);
    }
    console.log(`✓ [${this.callSid}] Mark completed: ${markName}`);
  }
  
  /**
   * Speak a response to the caller via TTS
   */
  async speakResponse(text, interrupt = false) {
    if (!text || text.trim() === '') return;
    
    console.log(`🗣️ [${this.callSid}] Speaking: "${text}"`);
    
    // Add to transcript
    this.transcript.push({
      timestamp: new Date().toISOString(),
      speaker: 'assistant',
      text: text.trim()
    });
    
    // If interrupt, clear any pending audio
    if (interrupt) {
      this.clearAudioBuffer();
    }
    
    try {
      // Generate TTS audio with ElevenLabs
      const pcmAudio = await this.elevenlabs.textToSpeech(text);
      
      // Convert to mulaw for Twilio
      const mulawAudio = audioUtils.pcmToMulaw(pcmAudio);
      
      // Send to Twilio in chunks
      await this.sendAudioToTwilio(mulawAudio);
      
      // Notify callback
      if (this.onResponse) {
        this.onResponse(text);
      }
    } catch (err) {
      console.error(`TTS Error for ${this.callSid}:`, err);
    }
  }
  
  /**
   * Send audio buffer to Twilio
   */
  async sendAudioToTwilio(audioBuffer) {
    // Twilio expects audio in ~20ms chunks (160 samples at 8kHz)
    const CHUNK_SIZE = 160;
    const chunks = [];
    
    for (let i = 0; i < audioBuffer.length; i += CHUNK_SIZE) {
      chunks.push(audioBuffer.slice(i, i + CHUNK_SIZE));
    }
    
    // Send each chunk
    for (const chunk of chunks) {
      const payload = Buffer.from(chunk).toString('base64');
      
      this.sendToTwilio({
        event: 'media',
        streamSid: this.streamSid,
        media: { payload }
      });
    }
    
    // Send a mark to know when playback completes
    const markName = `response-${uuidv4()}`;
    
    return new Promise((resolve) => {
      this.pendingMarks.set(markName, resolve);
      
      this.sendToTwilio({
        event: 'mark',
        streamSid: this.streamSid,
        mark: { name: markName }
      });
      
      // Timeout fallback in case mark never comes back
      setTimeout(() => {
        if (this.pendingMarks.has(markName)) {
          this.pendingMarks.delete(markName);
          resolve();
        }
      }, 30000);
    });
  }
  
  /**
   * Clear the Twilio audio buffer
   */
  clearAudioBuffer() {
    this.sendToTwilio({
      event: 'clear',
      streamSid: this.streamSid
    });
  }
  
  /**
   * Send a message to Twilio via WebSocket
   */
  sendToTwilio(message) {
    if (this.ws.readyState === 1) { // OPEN
      this.ws.send(JSON.stringify(message));
    }
  }
  
  /**
   * Get the full transcript
   */
  getTranscript() {
    return {
      callSid: this.callSid,
      direction: this.direction,
      from: this.from,
      to: this.to,
      startTime: this.startTime.toISOString(),
      endTime: this.endTime?.toISOString(),
      duration: this.duration,
      entries: this.transcript
    };
  }
  
  /**
   * Get session info (for API responses)
   */
  getInfo() {
    return {
      callSid: this.callSid,
      streamSid: this.streamSid,
      direction: this.direction,
      from: this.from,
      to: this.to,
      startTime: this.startTime.toISOString(),
      transcriptEntries: this.transcript.length,
      isActive: this.ws.readyState === 1
    };
  }
}
