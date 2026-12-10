export const sampleVoicemail = {
  id: 'setup-1',
  description: 'UNLOOP 음성메시지 샘플 · 합성 음성',
  transcript: '여보세요. 오늘은 괜찮다는 말 대신, 잠깐 쉬어도 된다고 말하고 싶었어요. 이 메시지를 듣는 동안만이라도 천천히 숨을 쉬어 봐요.',
  audio_version: 'unloop-sample-01',
  duration_seconds: 12,
};

export async function loadSampleVoicemail(signal) {
  const audio = new URL('./audio/sample-01.wav', import.meta.url);
  const response = await fetch(audio, { signal });
  if (!response.ok) throw new Error('샘플 음원을 불러올 수 없습니다.');
  return response.blob();
}
