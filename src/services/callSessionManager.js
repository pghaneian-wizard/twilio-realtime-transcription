/**
 * Call Session Manager
 * 
 * Manages active call sessions and coordinates with transcript storage.
 */

export class CallSessionManager {
  constructor(transcriptStore) {
    this.sessions = new Map();
    this.transcriptStore = transcriptStore;
  }
  
  /**
   * Add a new session
   */
  addSession(callSid, session) {
    this.sessions.set(callSid, session);
    console.log(`📋 Session added: ${callSid} (Active: ${this.sessions.size})`);
  }
  
  /**
   * Get a session by call SID
   */
  getSession(callSid) {
    return this.sessions.get(callSid);
  }
  
  /**
   * Remove a session
   */
  removeSession(callSid) {
    this.sessions.delete(callSid);
    console.log(`📋 Session removed: ${callSid} (Active: ${this.sessions.size})`);
  }
  
  /**
   * Finalize a session and save transcript
   */
  async finalizeSession(callSid) {
    const session = this.sessions.get(callSid);
    
    if (!session) {
      console.log(`⚠️ No session found for ${callSid} to finalize`);
      return null;
    }
    
    try {
      // Get the transcript
      const transcript = session.getTranscript();
      
      // Save to storage
      await this.transcriptStore.save(callSid, transcript);
      
      // Remove the session
      this.removeSession(callSid);
      
      return transcript;
    } catch (err) {
      console.error(`Error finalizing session ${callSid}:`, err);
      return null;
    }
  }
  
  /**
   * Get active session count
   */
  getActiveSessionCount() {
    return this.sessions.size;
  }
  
  /**
   * Get info for all active sessions
   */
  getActiveSessions() {
    const sessions = [];
    
    for (const [callSid, session] of this.sessions) {
      sessions.push(session.getInfo());
    }
    
    return sessions;
  }
  
  /**
   * Broadcast a message to all active sessions
   */
  async broadcastMessage(text) {
    const promises = [];
    
    for (const [callSid, session] of this.sessions) {
      promises.push(session.speakResponse(text));
    }
    
    await Promise.allSettled(promises);
  }
}
