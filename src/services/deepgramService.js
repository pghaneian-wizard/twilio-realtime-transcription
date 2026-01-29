/**
 * Deepgram Service
 * 
 * Handles real-time speech-to-text transcription using Deepgram's streaming API.
 * Optimized for Twilio Media Streams (mulaw 8kHz audio).
 */

import { createClient, LiveTranscriptionEvents } from '@deepgram/sdk';

export class DeepgramService {
  constructor() {
    this.apiKey = process.env.DEEPGRAM_API_KEY;
    if (!this.apiKey) {
      console.warn('⚠️ DEEPGRAM_API_KEY not set - transcription will not work');
    }
    
    this.connection = null;
    this.isConnected = false;
    
    // Callbacks
    this.onTranscript = null;
    this.onUtteranceEnd = null;
    this.onError = null;
  }
  
  /**
   * Connect to Deepgram's live transcription API
   */
  async connect() {
    if (!this.apiKey) {
      throw new Error('DEEPGRAM_API_KEY is not configured');
    }
    
    console.log('🔗 Connecting to Deepgram...');
    
    const deepgram = createClient(this.apiKey);
    
    // Create live transcription connection
    // Optimized for Twilio's mulaw 8kHz audio
    this.connection = deepgram.listen.live({
      model: 'nova-2-phonecall', // Optimized for phone calls
      language: 'en-US',
      smart_format: true,
      punctuate: true,
      interim_results: true,
      utterance_end_ms: 1000, // Detect end of speech after 1s silence
      vad_events: true,
      encoding: 'mulaw',
      sample_rate: 8000,
      channels: 1
    });
    
    // Set up event handlers
    this.connection.on(LiveTranscriptionEvents.Open, () => {
      console.log('✅ Deepgram connection opened');
      this.isConnected = true;
    });
    
    this.connection.on(LiveTranscriptionEvents.Close, () => {
      console.log('🔌 Deepgram connection closed');
      this.isConnected = false;
    });
    
    this.connection.on(LiveTranscriptionEvents.Transcript, (data) => {
      this.handleTranscriptEvent(data);
    });
    
    this.connection.on(LiveTranscriptionEvents.UtteranceEnd, () => {
      if (this.onUtteranceEnd) {
        this.onUtteranceEnd();
      }
    });
    
    this.connection.on(LiveTranscriptionEvents.Error, (err) => {
      console.error('Deepgram error:', err);
      if (this.onError) {
        this.onError(err);
      }
    });
    
    // Wait for connection to open
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('Deepgram connection timeout'));
      }, 10000);
      
      this.connection.on(LiveTranscriptionEvents.Open, () => {
        clearTimeout(timeout);
        resolve();
      });
      
      this.connection.on(LiveTranscriptionEvents.Error, (err) => {
        clearTimeout(timeout);
        reject(err);
      });
    });
  }
  
  /**
   * Handle transcript events from Deepgram
   */
  handleTranscriptEvent(data) {
    // Get the transcript text
    const transcript = data.channel?.alternatives?.[0]?.transcript;
    
    if (!transcript || transcript.trim() === '') {
      return;
    }
    
    const isFinal = data.is_final;
    const speechFinal = data.speech_final;
    
    // Only process if we have a callback
    if (this.onTranscript) {
      this.onTranscript(transcript, isFinal, 'caller');
    }
  }
  
  /**
   * Send audio data to Deepgram
   */
  sendAudio(base64Audio) {
    if (!this.isConnected || !this.connection) {
      return;
    }
    
    try {
      // Decode base64 and send as buffer
      const audioBuffer = Buffer.from(base64Audio, 'base64');
      this.connection.send(audioBuffer);
    } catch (err) {
      console.error('Error sending audio to Deepgram:', err);
    }
  }
  
  /**
   * Send keep-alive to prevent timeout
   */
  keepAlive() {
    if (this.isConnected && this.connection) {
      this.connection.keepAlive();
    }
  }
  
  /**
   * Disconnect from Deepgram
   */
  async disconnect() {
    if (this.connection) {
      console.log('🔌 Disconnecting from Deepgram...');
      this.connection.finish();
      this.connection = null;
      this.isConnected = false;
    }
  }
}
