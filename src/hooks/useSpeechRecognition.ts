import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

type SpeechHook = {
  supported: boolean
  listening: boolean
  transcript: string
  error: string
  start: () => void
  stop: () => void
  clearTranscript: () => void
}

export function useSpeechRecognition(onTranscript?: (text: string) => void): SpeechHook {
  const recognitionRef = useRef<SpeechRecognition | null>(null)
  const [listening, setListening] = useState(false)
  const [transcript, setTranscript] = useState('')
  const [error, setError] = useState('')

  const SpeechRecognitionConstructor = useMemo(
    () => window.SpeechRecognition ?? window.webkitSpeechRecognition,
    [],
  )

  useEffect(() => {
    if (!SpeechRecognitionConstructor) {
      return
    }

    const recognition = new SpeechRecognitionConstructor()
    recognition.continuous = false
    recognition.interimResults = true
    recognition.lang = 'en-US'

    recognition.onstart = () => {
      setListening(true)
      setError('')
    }

    recognition.onend = () => {
      setListening(false)
    }

    recognition.onerror = (event) => {
      setError(event.error || 'Speech recognition failed.')
      setListening(false)
    }

    recognition.onresult = (event) => {
      const text = Array.from(event.results)
        .map((result) => result[0]?.transcript ?? '')
        .join(' ')
        .trim()

      setTranscript(text)
      onTranscript?.(text)
    }

    recognitionRef.current = recognition

    return () => recognition.stop()
  }, [SpeechRecognitionConstructor, onTranscript])

  const start = useCallback(() => {
    if (!recognitionRef.current) {
      setError('Voice input needs Chrome or another Web Speech compatible browser.')
      return
    }

    recognitionRef.current.start()
  }, [])

  const stop = useCallback(() => {
    recognitionRef.current?.stop()
  }, [])

  const clearTranscript = useCallback(() => {
    setTranscript('')
  }, [])

  return {
    supported: Boolean(SpeechRecognitionConstructor),
    listening,
    transcript,
    error,
    start,
    stop,
    clearTranscript,
  }
}
