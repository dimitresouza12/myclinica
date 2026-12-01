'use client'
import { useEffect, useMemo, useState } from 'react'
import { SelectMenu } from '@/components/ui/SelectMenu'
import { WhatsAppTemplatePicker } from './WhatsAppTemplatePicker'
import { whatsappApi } from './whatsappApi'
import { validateSettings, MAX_REPLY, type WhatsAppSettings } from '@/lib/whatsapp/settings'
import { CONFIRM_PRESETS, LEMBRETE_PRESETS, ANIVERSARIO_PRESETS } from '@/lib/whatsapp/templatePresets'
import { renderMessage, renderBirthdayMessage } from '@/lib/whatsapp/message'
import { zonedTimeToUtc } from '@/lib/whatsapp/window'
import { WARMUP_DAILY_LIMITS, PAUSE_WINDOW_MS } from '@/lib/whatsapp/safety'
import styles from './WhatsAppSettingsForm.module.css'

/** Horas de 30 em 30 min dentro do horário permitido (e o valor já salvo, mesmo que tenha ficado de fora). */
function timeOptions(start: string, end: string, current: string) {
  const out: string[] = []
  const [sh, sm] = start.split(':').map(Number)
  const [eh, em] = end.split(':').map(Number)
  for (let m = sh * 60 + sm; m <= eh * 60 + em; m += 30) {
    out.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`)
  }
  if (!out.includes(current)) out.push(current)
  return out.sort().map(v => ({ value: v, label: v }))
}

/** Opções do horário permitido (abertura e fechamento): 05:00 às 22:00, de 30 em 30 min. */
const WINDOW_OPTIONS = timeOptions('05:00', '22:00', '05:00')

/** Consulta de exemplo para a prévia: amanhã às 14h no fuso da clínica. */
function sampleAppointmentAt(tz: string): Date {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(new Date(Date.now() + 86_400_000))
  const n = (t: string) => Number(parts.find(p => p.type === t)?.value)
  return zonedTimeToUtc(n('year'), n('month'), n('day'), 14, 0, tz)
}

function Switch({ checked, disabled, onChange, label }: { checked: boolean; disabled?: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className={`${styles.switch} ${disabled ? styles.switchDisabled : ''}`}>
      <input type="checkbox" role="switch" aria-label={label} checked={checked} disabled={disabled} onChange={e => onChange(e.target.checked)} />
      <span className={styles.track}><span className={styles.thumb} /></span>
      <span className={styles.switchText}>{checked ? 'Ligada' : 'Desligada'}</span>
    </label>
  )
}

export function WhatsAppSettingsForm({ connected, demo = false }: { connected: boolean; demo?: boolean }) {
  const [form, setForm] = useState<WhatsAppSettings | null>(null)
  const [saved, setSaved] = useState<WhatsAppSettings | null>(null)
  const [loadError, setLoadError] = useState('')
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    let alive = true
    whatsappApi<WhatsAppSettings>('/api/whatsapp/settings')
      .then(s => { if (alive) { setForm(s); setSaved(s) } })
      .catch(e => { if (alive) setLoadError(e instanceof Error ? e.message : 'Não foi possível carregar as configurações') })
    return () => { alive = false }
  }, [])

  const patch = (changes: Partial<WhatsAppSettings>) => {
    setForm(f => (f ? { ...f, ...changes } : f))
    setMsg(null)
  }

  const dirty = !!form && !!saved && JSON.stringify(form) !== JSON.stringify(saved)
  const validation = useMemo(() => (form ? validateSettings(form) : null), [form])

  const sample = useMemo(() => {
    if (!form) return null
    return {
      paciente: 'Maria da Silva',
      clinica: 'Sua Clínica',
      profissional: 'Dra. Ana',
      appointmentAt: sampleAppointmentAt(form.timezone),
      now: new Date(),
      timezone: form.timezone,
    }
  }, [form])

  async function handleSave() {
    if (!form) return
    const v = validateSettings(form)
    if (!v.ok) { setMsg({ ok: false, text: v.error }); return }
    setSaving(true); setMsg(null)
    try {
      const s = await whatsappApi<WhatsAppSettings>('/api/whatsapp/settings', { method: 'PUT', body: v.value })
      setForm(s); setSaved(s)
      setMsg({ ok: true, text: 'Configurações salvas.' })
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Não foi possível salvar' })
    } finally {
      setSaving(false)
    }
  }

  if (loadError) return <div className={styles.card}><p className={styles.error} role="alert">{loadError}</p></div>
  if (!form || !sample) return <div className={styles.card}><p className={styles.muted}>Carregando configurações…</p></div>

  const anyOn = form.confirmEnabled || form.lembreteEnabled || form.aniversarioEnabled
  // sem WhatsApp conectado só dá para desligar (ligar exigiria a conexão)
  const canToggle = (on: boolean) => connected || on
  const timeOpts = (current: string) => timeOptions(form.windowStart, form.windowEnd, current)
  const confirmTimeKey = form.confirmMode === 'no_dia' ? 'noDiaSendTime' : 'vesperaSendTime'
  const confirmDayOptions = [
    { value: 'vespera', label: 'na véspera' },
    { value: 'no_dia', label: 'no dia da consulta', disabled: form.lembreteEnabled },
  ]

  function toggleLembrete(on: boolean) {
    // com o lembrete ligado a confirmação sai na véspera (no dia, as duas mensagens sairiam juntas)
    patch(on && form!.confirmMode === 'no_dia' ? { lembreteEnabled: true, confirmMode: 'vespera' } : { lembreteEnabled: on })
  }

  return (
    <div className={styles.card}>
      <div>
        <h2 className={styles.title}>Envios automáticos pelo WhatsApp</h2>
        <p className={styles.desc}>
          Escolha o que o sistema envia sozinho aos pacientes: a confirmação da consulta, o lembrete e a mensagem de aniversário.
          Cada um liga e desliga separadamente e você escolhe o modelo da mensagem. Todos começam desligados.
        </p>
      </div>
      {!connected && !anyOn && (
        <p className={styles.hint}>Conecte o WhatsApp da clínica acima para poder ligar os envios automáticos.</p>
      )}
      <p className={styles.hint}>
        Para proteger o número da clínica, um número recém-conectado (ou parado há 3 dias) envia no máximo{' '}
        {WARMUP_DAILY_LIMITS[0]} mensagens no primeiro dia, subindo até {WARMUP_DAILY_LIMITS[WARMUP_DAILY_LIMITS.length - 1]}{' '}
        no {WARMUP_DAILY_LIMITS.length}º dia, sempre começando pelas consultas mais próximas. Se vários envios falharem seguidos,
        o sistema pausa por {PAUSE_WINDOW_MS / 60_000} minutos e avisa nos alertas. Quem respondeu PARAR não recebe nenhuma delas.
      </p>

      {/* ── confirmação ── */}
      <section className={styles.section} aria-labelledby="wa-sec-confirm">
        <div className={styles.sectionHead}>
          <div>
            <h3 id="wa-sec-confirm" className={styles.sectionTitle}>Confirmação da consulta</h3>
            <p className={styles.optionSub}>
              Pede ao paciente que responda SIM ou NÃO. Com SIM, a consulta passa para confirmada na Agenda; com NÃO, a recepção recebe o aviso para remarcar.
            </p>
          </div>
          <Switch label="Confirmação da consulta" checked={form.confirmEnabled} disabled={!canToggle(form.confirmEnabled)} onChange={v => patch({ confirmEnabled: v })} />
        </div>

        {form.confirmEnabled && (
          <div className={styles.sectionBody}>
            <div className={styles.sentence}>
              <span>Enviar</span>
              <span className={styles.inline}>
                <SelectMenu ariaLabel="Dia da confirmação" variant="field" value={form.confirmMode === 'no_dia' ? 'no_dia' : 'vespera'}
                  onChange={v => patch({ confirmMode: v === 'no_dia' ? 'no_dia' : 'vespera' })} options={confirmDayOptions} />
              </span>
              <span className={styles.timePart}>
                <span>às</span>
                <span className={styles.inlineShort}>
                  <SelectMenu ariaLabel="Hora da confirmação" variant="field" value={form[confirmTimeKey]}
                    onChange={v => patch({ [confirmTimeKey]: v })} options={timeOpts(form[confirmTimeKey])} />
                </span>
              </span>
            </div>
            {form.lembreteEnabled && (
              <p className={styles.hint}>Com o lembrete ligado, a confirmação sai na véspera: no dia da consulta o paciente receberia as duas mensagens juntas.</p>
            )}

            <WhatsAppTemplatePicker
              name="wa-template-confirm"
              legend="Modelo da mensagem"
              presets={CONFIRM_PRESETS}
              value={form.messageTemplate}
              onChange={v => patch({ messageTemplate: v })}
              render={t => renderMessage(t, sample, { askReply: true })}
            />
            <p className={styles.hint}>
              A frase pedindo para responder SIM ou NÃO é adicionada automaticamente e não pode ser removida: é ela que permite ao sistema entender a resposta.
            </p>

            <div className={styles.twoCols}>
              <div className={styles.field}>
                <label className={styles.label} htmlFor="wa-yes">Resposta quando o paciente confirma</label>
                <textarea id="wa-yes" className={`${styles.input} ${styles.textarea}`} rows={3} maxLength={MAX_REPLY} value={form.replyYesText} onChange={e => patch({ replyYesText: e.target.value })} />
              </div>
              <div className={styles.field}>
                <label className={styles.label} htmlFor="wa-no">Resposta quando o paciente pede para remarcar</label>
                <textarea id="wa-no" className={`${styles.input} ${styles.textarea}`} rows={3} maxLength={MAX_REPLY} value={form.replyNoText} onChange={e => patch({ replyNoText: e.target.value })} />
              </div>
            </div>
          </div>
        )}
      </section>

      {/* ── lembrete ── */}
      <section className={styles.section} aria-labelledby="wa-sec-lembrete">
        <div className={styles.sectionHead}>
          <div>
            <h3 id="wa-sec-lembrete" className={styles.sectionTitle}>Lembrete da consulta</h3>
            <p className={styles.optionSub}>
              Avisa o paciente no dia da consulta, inclusive quem já confirmou. Não pede resposta.
            </p>
          </div>
          <Switch label="Lembrete da consulta" checked={form.lembreteEnabled} disabled={!canToggle(form.lembreteEnabled)} onChange={toggleLembrete} />
        </div>

        {form.lembreteEnabled && (
          <div className={styles.sectionBody}>
            <div className={styles.sentence}>
              <span>Enviar no dia da consulta, às</span>
              <span className={styles.inlineShort}>
                <SelectMenu ariaLabel="Hora do lembrete" variant="field" value={form.lembreteSendTime}
                  onChange={v => patch({ lembreteSendTime: v })} options={timeOpts(form.lembreteSendTime)} />
              </span>
            </div>
            <p className={styles.hint}>Se a consulta for mais cedo que essa hora, o lembrete sai antes, pelo menos 1 hora antes da consulta.</p>
            <WhatsAppTemplatePicker
              name="wa-template-lembrete"
              legend="Modelo da mensagem"
              presets={LEMBRETE_PRESETS}
              value={form.lembreteTemplate}
              onChange={v => patch({ lembreteTemplate: v })}
              render={t => renderMessage(t, sample, { askReply: false })}
            />
          </div>
        )}
      </section>

      {/* ── aniversário ── */}
      <section className={styles.section} aria-labelledby="wa-sec-aniversario">
        <div className={styles.sectionHead}>
          <div>
            <h3 id="wa-sec-aniversario" className={styles.sectionTitle}>Mensagem de aniversário</h3>
            <p className={styles.optionSub}>
              No dia do aniversário, o paciente com telefone cadastrado recebe uma mensagem de parabéns. Uma vez por ano, por paciente.
            </p>
          </div>
          <Switch label="Mensagem de aniversário" checked={form.aniversarioEnabled} disabled={!canToggle(form.aniversarioEnabled)} onChange={v => patch({ aniversarioEnabled: v })} />
        </div>

        {form.aniversarioEnabled && (
          <div className={styles.sectionBody}>
            <div className={styles.sentence}>
              <span>Enviar no dia do aniversário, às</span>
              <span className={styles.inlineShort}>
                <SelectMenu ariaLabel="Hora da mensagem de aniversário" variant="field" value={form.aniversarioSendTime}
                  onChange={v => patch({ aniversarioSendTime: v })} options={timeOpts(form.aniversarioSendTime)} />
              </span>
            </div>
            <WhatsAppTemplatePicker
              name="wa-template-aniversario"
              legend="Modelo da mensagem"
              presets={ANIVERSARIO_PRESETS}
              value={form.aniversarioTemplate}
              onChange={v => patch({ aniversarioTemplate: v })}
              render={t => renderBirthdayMessage(t, { paciente: sample.paciente, clinica: sample.clinica })}
            />
          </div>
        )}
      </section>

      {/* ── regras comuns, recolhidas ── */}
      <details className={styles.advanced}>
        <summary className={styles.advancedSummary}>Avançado</summary>
        <div className={styles.advancedBody}>
          <fieldset className={styles.fieldsetPlain}>
            <legend className={styles.legend}>Horário permitido para envio</legend>
            <div className={styles.twoCols}>
              <div className={styles.field}>
                <span className={styles.label}>Das</span>
                <SelectMenu ariaLabel="Início do horário permitido" value={form.windowStart} onChange={v => patch({ windowStart: v })} options={WINDOW_OPTIONS} />
              </div>
              <div className={styles.field}>
                <span className={styles.label}>Até as</span>
                <SelectMenu ariaLabel="Fim do horário permitido" value={form.windowEnd} onChange={v => patch({ windowEnd: v })} options={WINDOW_OPTIONS} />
              </div>
            </div>
            <p className={styles.hint}>Vale para os três envios: nenhuma mensagem sai fora desse horário. O que cair de madrugada espera o horário abrir. As horas escolhidas acima precisam estar dentro dele.</p>
          </fieldset>

          <fieldset className={styles.fieldsetPlain}>
            <legend className={styles.legend}>Consulta marcada depois do horário de envio</legend>
            <label className={styles.radioRow}>
              <input type="radio" name="wa-late" checked={form.lateBookingPolicy === 'enviar_agora'} onChange={() => patch({ lateBookingPolicy: 'enviar_agora' })} />
              Enviar assim que possível
            </label>
            <label className={styles.radioRow}>
              <input type="radio" name="wa-late" checked={form.lateBookingPolicy === 'nao_enviar'} onChange={() => patch({ lateBookingPolicy: 'nao_enviar' })} />
              Não enviar
            </label>
          </fieldset>
        </div>
      </details>

      {msg && <p className={msg.ok ? styles.ok : styles.error} role="status">{msg.text}</p>}
      {!msg && validation && !validation.ok && dirty && <p className={styles.error}>{validation.error}</p>}

      <div className={styles.actions}>
        <button className={styles.btnPrimary} onClick={handleSave} disabled={demo || saving || !dirty || (!!validation && !validation.ok)} aria-describedby={demo ? 'wa-settings-demo-note' : undefined}>
          {saving ? 'Salvando…' : 'Salvar configurações'}
        </button>
        {demo && <span id="wa-settings-demo-note" className={styles.muted}>Envio de mensagens desativado na conta de demonstração.</span>}
        {dirty && !saving && <span className={styles.muted}>Há alterações não salvas.</span>}
      </div>
    </div>
  )
}
