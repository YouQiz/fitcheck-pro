const SAME_MSG_COOLDOWN_MS = 3500;
const GLOBAL_CORRECTION_INTERVAL_MS = 7000;

export class VoiceCoach {
  private enabled = true;
  private lastGlobalCorrectionMs = -Infinity;
  private lastByText = new Map<string, number>();

  isSupported(): boolean {
    return typeof window !== 'undefined' && 'speechSynthesis' in window;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.stop();
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  stop(): void {
    if (this.isSupported()) {
      window.speechSynthesis.cancel();
    }
  }

  /**
   * Speaks corrective cues with anti-spam throttling (3.5s per same message, 7s global),
   * while allowing priority milestone cues (like rep completions or explicit demo triggers).
   */
  speak(text: string, priority: 'correction' | 'milestone' | 'immediate' = 'correction'): void {
    if (!this.enabled || !this.isSupported() || !text.trim()) return;

    const now = performance.now();
    const lastSame = this.lastByText.get(text) ?? -Infinity;

    if (priority === 'correction') {
      if (now - lastSame < SAME_MSG_COOLDOWN_MS) return;
      if (now - this.lastGlobalCorrectionMs < GLOBAL_CORRECTION_INTERVAL_MS) return;
      this.lastGlobalCorrectionMs = now;
    } else if (priority === 'milestone') {
      if (now - lastSame < 1200) return;
    }

    this.lastByText.set(text, now);

    try {
      if (priority === 'immediate') {
        window.speechSynthesis.cancel();
      } else if (window.speechSynthesis.speaking) {
        return;
      }

      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'zh-CN';
      utter.rate = 1.08;
      utter.pitch = 1.0;
      utter.volume = 0.92;
      window.speechSynthesis.speak(utter);
    } catch {
      // Ignore browser autoplay speech restrictions gracefully
    }
  }
}

export const voiceCoach = new VoiceCoach();
