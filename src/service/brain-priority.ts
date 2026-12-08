/**
 * Приоритеты запросов к мозгу.
 *
 * Волна (получение треков) важнее телеметрии: пока запрос волны в полёте,
 * фоновый флаш событий ждёт. События при этом не теряются: свежие скипы и
 * оценки уже уезжают внутри wave/continue (recent_events, ratings_delta),
 * а отдельная пачка отправится сразу после.
 *
 * Отдельный модуль, а не флаг в brain-wave: brain-events импортирует
 * brain-wave, и обратная зависимость дала бы цикл.
 */
let waveInFlight = false

export function isWaveInFlight(): boolean {
  return waveInFlight
}

export function setWaveInFlight(value: boolean): void {
  waveInFlight = value
}
