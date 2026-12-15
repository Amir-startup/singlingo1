// Russian voice synthesis helper for the AI Slime mascot (Web Speech API)

class SlimeVoice {
  public enabled = true;
  private speaking = false;

  isSupported(): boolean {
    return typeof window !== "undefined" && "speechSynthesis" in window;
  }

  stop(): void {
    if (!this.isSupported()) return;
    try {
      window.speechSynthesis.cancel();
      this.speaking = false;
    } catch {
      // ignore
    }
  }

  speak(
    text: string,
    options?: {
      pitch?: number;
      rate?: number;
      onStart?: () => void;
      onEnd?: () => void;
    }
  ): boolean {
    if (!this.enabled || !this.isSupported() || !text.trim()) return false;

    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = "ru-RU";
      utter.pitch = options?.pitch ?? 1.15;
      utter.rate = options?.rate ?? 1.02;

      const voices = window.speechSynthesis.getVoices();
      const ruVoice =
        voices.find((v) => v.lang.toLowerCase().startsWith("ru")) ?? null;
      if (ruVoice) {
        utter.voice = ruVoice;
      }

      utter.onstart = () => {
        this.speaking = true;
        options?.onStart?.();
      };
      utter.onend = () => {
        this.speaking = false;
        options?.onEnd?.();
      };
      utter.onerror = () => {
        this.speaking = false;
        options?.onEnd?.();
      };

      window.speechSynthesis.speak(utter);
      return true;
    } catch {
      this.speaking = false;
      return false;
    }
  }

  isSpeaking(): boolean {
    return this.speaking;
  }
}

export const slimeVoice = new SlimeVoice();
