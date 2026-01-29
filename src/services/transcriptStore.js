/**
 * Transcript Store
 * 
 * Stores and retrieves call transcripts from the filesystem.
 */

import { readFile, writeFile, readdir, mkdir } from 'fs/promises';
import { join } from 'path';
import { existsSync } from 'fs';

export class TranscriptStore {
  constructor(directory) {
    this.directory = directory;
  }
  
  /**
   * Ensure the storage directory exists
   */
  async ensureDirectory() {
    if (!existsSync(this.directory)) {
      await mkdir(this.directory, { recursive: true });
    }
  }
  
  /**
   * Get the file path for a transcript
   */
  getFilePath(callSid) {
    // Sanitize the call SID for use as filename
    const safeSid = callSid.replace(/[^a-zA-Z0-9]/g, '_');
    return join(this.directory, `${safeSid}.json`);
  }
  
  /**
   * Save a transcript
   */
  async save(callSid, transcript) {
    await this.ensureDirectory();
    
    const filePath = this.getFilePath(callSid);
    
    const data = {
      ...transcript,
      savedAt: new Date().toISOString()
    };
    
    await writeFile(filePath, JSON.stringify(data, null, 2));
    console.log(`💾 Transcript saved: ${filePath}`);
    
    return filePath;
  }
  
  /**
   * Get a transcript by call SID
   */
  async get(callSid) {
    const filePath = this.getFilePath(callSid);
    
    try {
      const content = await readFile(filePath, 'utf-8');
      return JSON.parse(content);
    } catch (err) {
      if (err.code === 'ENOENT') {
        return null;
      }
      throw err;
    }
  }
  
  /**
   * List all transcripts
   */
  async list() {
    await this.ensureDirectory();
    
    const files = await readdir(this.directory);
    const transcripts = [];
    
    for (const file of files) {
      if (file.endsWith('.json')) {
        try {
          const content = await readFile(join(this.directory, file), 'utf-8');
          const data = JSON.parse(content);
          
          // Return summary info, not full entries
          transcripts.push({
            callSid: data.callSid,
            direction: data.direction,
            from: data.from,
            to: data.to,
            startTime: data.startTime,
            endTime: data.endTime,
            duration: data.duration,
            entryCount: data.entries?.length || 0,
            savedAt: data.savedAt
          });
        } catch (err) {
          console.error(`Error reading transcript ${file}:`, err);
        }
      }
    }
    
    // Sort by start time descending
    transcripts.sort((a, b) => new Date(b.startTime) - new Date(a.startTime));
    
    return transcripts;
  }
  
  /**
   * Delete a transcript
   */
  async delete(callSid) {
    const filePath = this.getFilePath(callSid);
    
    try {
      await readFile(filePath); // Check if exists
      const { unlink } = await import('fs/promises');
      await unlink(filePath);
      return true;
    } catch (err) {
      if (err.code === 'ENOENT') {
        return false;
      }
      throw err;
    }
  }
  
  /**
   * Export transcript as text
   */
  async exportAsText(callSid) {
    const transcript = await this.get(callSid);
    
    if (!transcript) {
      return null;
    }
    
    const lines = [
      `Call Transcript: ${transcript.callSid}`,
      `Direction: ${transcript.direction}`,
      `From: ${transcript.from}`,
      `To: ${transcript.to}`,
      `Start: ${transcript.startTime}`,
      `End: ${transcript.endTime}`,
      `Duration: ${transcript.duration}s`,
      '',
      '--- Conversation ---',
      ''
    ];
    
    for (const entry of transcript.entries) {
      if (entry.type === 'dtmf') {
        lines.push(`[DTMF: ${entry.digit}]`);
      } else {
        const speaker = entry.speaker === 'caller' ? 'Caller' : 'Assistant';
        lines.push(`${speaker}: ${entry.text}`);
      }
    }
    
    return lines.join('\n');
  }
}
