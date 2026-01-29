/**
 * Audio Utilities
 * 
 * Handles audio format conversions between:
 * - PCM (16-bit linear) - used by ElevenLabs
 * - mulaw (8-bit) - used by Twilio Media Streams
 * 
 * Both at 8kHz sample rate.
 */

// mulaw encoding table
const MULAW_MAX = 0x1FFF;
const MULAW_BIAS = 33;

/**
 * Encode a 16-bit PCM sample to 8-bit mulaw
 */
function linearToMulaw(sample) {
  // Get the sign
  const sign = (sample >> 8) & 0x80;
  
  // Get magnitude
  if (sign !== 0) {
    sample = -sample;
  }
  
  // Clip to max
  if (sample > MULAW_MAX) {
    sample = MULAW_MAX;
  }
  
  // Add bias
  sample += MULAW_BIAS;
  
  // Find the segment
  let exponent = 7;
  let mask = 0x4000;
  
  while ((sample & mask) === 0 && exponent > 0) {
    exponent--;
    mask >>= 1;
  }
  
  // Get mantissa
  const mantissa = (sample >> (exponent + 3)) & 0x0F;
  
  // Combine into mulaw byte
  const mulawByte = ~(sign | (exponent << 4) | mantissa);
  
  return mulawByte & 0xFF;
}

/**
 * Decode 8-bit mulaw to 16-bit PCM sample
 */
function mulawToLinear(mulawByte) {
  // Complement the byte
  mulawByte = ~mulawByte;
  
  // Extract sign, exponent, mantissa
  const sign = (mulawByte & 0x80);
  const exponent = (mulawByte >> 4) & 0x07;
  const mantissa = mulawByte & 0x0F;
  
  // Decode
  let sample = (mantissa << (exponent + 3)) + MULAW_BIAS;
  sample = sample << (exponent + 2);
  
  // Apply sign
  if (sign !== 0) {
    sample = -sample;
  }
  
  // Clamp to 16-bit range
  return Math.max(-32768, Math.min(32767, sample));
}

/**
 * Convert PCM buffer (16-bit signed, little-endian) to mulaw buffer
 */
function pcmToMulaw(pcmBuffer) {
  // PCM is 16-bit, so buffer length is sample count * 2
  const sampleCount = pcmBuffer.length / 2;
  const mulawBuffer = Buffer.alloc(sampleCount);
  
  for (let i = 0; i < sampleCount; i++) {
    // Read 16-bit signed little-endian sample
    const sample = pcmBuffer.readInt16LE(i * 2);
    mulawBuffer[i] = linearToMulaw(sample);
  }
  
  return mulawBuffer;
}

/**
 * Convert mulaw buffer to PCM buffer (16-bit signed, little-endian)
 */
function mulawToPcm(mulawBuffer) {
  const pcmBuffer = Buffer.alloc(mulawBuffer.length * 2);
  
  for (let i = 0; i < mulawBuffer.length; i++) {
    const sample = mulawToLinear(mulawBuffer[i]);
    pcmBuffer.writeInt16LE(sample, i * 2);
  }
  
  return pcmBuffer;
}

/**
 * Convert base64 mulaw audio to PCM buffer
 */
function base64MulawToPcm(base64Audio) {
  const mulawBuffer = Buffer.from(base64Audio, 'base64');
  return mulawToPcm(mulawBuffer);
}

/**
 * Convert PCM buffer to base64 mulaw
 */
function pcmToBase64Mulaw(pcmBuffer) {
  const mulawBuffer = pcmToMulaw(pcmBuffer);
  return mulawBuffer.toString('base64');
}

/**
 * Generate silence in mulaw format
 */
function generateSilence(durationMs, sampleRate = 8000) {
  const sampleCount = Math.floor((durationMs / 1000) * sampleRate);
  const silenceBuffer = Buffer.alloc(sampleCount);
  
  // mulaw silence byte is 0xFF (or 0x7F depending on convention)
  silenceBuffer.fill(0xFF);
  
  return silenceBuffer;
}

export const audioUtils = {
  linearToMulaw,
  mulawToLinear,
  pcmToMulaw,
  mulawToPcm,
  base64MulawToPcm,
  pcmToBase64Mulaw,
  generateSilence
};
