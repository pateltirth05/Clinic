import { useEffect, useRef, useState } from "react";
import { Mic, MicOff, Square } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

const getSpeechRecognition = () =>
  typeof window !== "undefined"
    ? window.SpeechRecognition || window.webkitSpeechRecognition
    : null;

/**
 * Reusable browser Web Speech API mic button.
 * Appends transcribed speech via `onTranscript(text)` so the doctor can review & edit manually.
 */
export function VoiceMicButton({
  onTranscript,
  onInterim,
  lang = "en-IN",
  label,
  className,
}) {
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef(null);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore cleanup error
      }
    };
  }, []);

  const toggle = () => {
    const SpeechRecognition = getSpeechRecognition();
    if (!SpeechRecognition) {
      toast.error("Voice typing is not supported in this browser. Please use Chrome or Edge, or type manually.");
      return;
    }

    if (listening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      setListening(false);
      onInterim?.("");
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.lang = lang;
      recognition.continuous = true;
      recognition.interimResults = true;

      recognition.onstart = () => {
        setListening(true);
      };

      recognition.onresult = (event) => {
        let finalText = "";
        let interimText = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          if (result.isFinal) {
            finalText += result[0].transcript;
          } else {
            interimText += result[0].transcript;
          }
        }
        if (finalText.trim()) {
          onTranscript?.(finalText.trim());
        }
        onInterim?.(interimText.trim());
      };

      recognition.onerror = (event) => {
        if (event.error === "not-allowed") {
          toast.error("Microphone permission denied. Please allow mic access in your browser.");
        } else if (event.error !== "no-speech" && event.error !== "aborted") {
          toast.error(`Voice input error: ${event.error}`);
        }
        setListening(false);
        onInterim?.("");
      };

      recognition.onend = () => {
        setListening(false);
        onInterim?.("");
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      toast.error("Could not start microphone. Please type manually.");
      setListening(false);
    }
  };

  return (
    <button
      type="button"
      onClick={toggle}
      title={listening ? "Stop voice typing" : "Start voice typing (speak & review manually)"}
      className={cn(
        "inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-medium transition-colors cursor-pointer shrink-0",
        listening
          ? "border-rose-300 bg-rose-50 text-rose-700 animate-pulse"
          : "border-slate-200 bg-white text-slate-600 hover:border-teal-400 hover:bg-teal-50 hover:text-teal-800",
        className
      )}
    >
      {listening ? (
        <>
          <Square className="h-2.5 w-2.5 fill-rose-600" />
          <span>{label ? "Stop" : "Listening..."}</span>
        </>
      ) : (
        <>
          <Mic className="h-3 w-3" />
          {label && <span>{label}</span>}
        </>
      )}
    </button>
  );
}

export function isVoiceSupported() {
  return Boolean(getSpeechRecognition());
}
