/**
 * ElevenLabs Service
 * 
 * Handles text-to-speech conversion using ElevenLabs API.
 * Returns PCM audio that can be converted to mulaw for Twilio.
 */

export class ElevenLabsService {
  constructor() {
    this.apiKey = process.env.ELEVENLABS_API_KEY;
    this.voiceId = process.env.ELEVENLABS_VOICE_ID || 'EXAVITQu4vr4xnSDxMaL'; // Default: Sarah
    this.baseUrl = 'https://api.elevenlabs.io/v1';
    
    if (!this.apiKey) {
      console.warn('⚠️ ELEVENLABS_API_KEY not set - TTS will not work');
    }
  }
  
  /**
   * Convert text to speech
   * Returns PCM audio buffer (16-bit, 8kHz for Twilio compatibility)
   */
  async textToSpeech(text) {
    if (!this.apiKey) {
      throw new Error('ELEVENLABS_API_KEY is not configured');
    }
    
    const url = `${this.baseUrl}/text-to-speech/${this.voiceId}`;
    
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Accept': 'audio/wav',
        'Content-Type': 'application/json',
        'xi-api-key': this.apiKey
      },
      body: JSON.stringify({
        text,
        model_id: 'eleven_turbo_v2_5', // Fast model for real-time
        voice_settings: {
          stability: 0.5,
          similarity_boost: 0.75,
          style: 0.0,
          use_speaker_boost: true
        },
        output_format: 'pcm_8000' // 8kHz PCM for Twilio
      })
    });
    
    if (!response.ok) {
      const error = await response.text();
      throw new Error(`ElevenLabs API error: ${response.status} - ${error}`);
    }
    
    // Get the raw PCM audio
    const arrayBuffer = await response.arrayBuffer();
    return Buffer.from(arrayBuffer);
  }
  
  /**
   * Convert text to speech with streaming
   * Yields chunks as they become available
   */
  async *textToSpeechStream(text) {
    if (!this.apiKey) {
      throw new Error('ELEVENLABS_API_KEY is not configured');
    }
    
    const url = `${this.baseUrl}/text-to-speech/${this.voiceId}/stream`;
    
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Accept': 'audio/mpeg',
        'Content-Type': 'application/json',
        'xi-api-key': this.apiKey
      },
      body: JSON.stringify({
        text,
        model_id: 'eleven_turbo_v2_5',
        voice_settings: {
          stability: 0.5,
          similarity_boost: 0.75
        }
      })
    });
    
    if (!response.ok) {
      throw new Error(`ElevenLabs API error: ${response.status}`);
    }
    
    // Stream the response
    const reader = response.body.getReader();
    
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      yield value;
    }
  }
  
  /**
   * Get available voices
   */
  async getVoices() {
    if (!this.apiKey) {
      throw new Error('ELEVENLABS_API_KEY is not configured');
    }
    
    const response = await fetch(`${this.baseUrl}/voices`, {
      headers: {
        'xi-api-key': this.apiKey
      }
    });
    
    if (!response.ok) {
      throw new Error(`ElevenLabs API error: ${response.status}`);
    }
    
    const data = await response.json();
    return data.voices;
  }
  
  /**
   * Set the voice to use
   */
  setVoice(voiceId) {
    this.voiceId = voiceId;
  }
}
