import React, { useEffect, useMemo, useState } from 'react'

import { updateExcludedAnonymousIps, type AppSettings } from '../../services/adminService'
import logger from '../../utils/logger'

interface ExcludedAnonymousIpsControlProps {
  appSettings: AppSettings | null
  fetchAppSettings: () => Promise<void>
  setError: (err: string | null) => void
}

function isValidIpOrCidr(value: string): boolean {
  const trimmed = value.trim()
  if (!trimmed) return false
  const [address, prefix, extra] = trimmed.split('/')
  if (extra !== undefined) return false
  const ipv4 = /^(?:\d{1,3}\.){3}\d{1,3}$/
  const ipv6 = /^[0-9a-fA-F:]+$/
  const looksLikeIp = ipv4.test(address) || (address.includes(':') && ipv6.test(address))
  if (!looksLikeIp) return false
  if (prefix === undefined) return true
  if (!/^\d{1,3}$/.test(prefix)) return false
  const prefixNum = Number(prefix)
  const maxPrefix = address.includes(':') ? 128 : 32
  return prefixNum >= 0 && prefixNum <= maxPrefix
}

const ExcludedAnonymousIpsControl: React.FC<ExcludedAnonymousIpsControlProps> = ({
  appSettings,
  fetchAppSettings,
  setError,
}) => {
  const savedIps = useMemo(
    () => appSettings?.excluded_anonymous_ips ?? [],
    [appSettings?.excluded_anonymous_ips]
  )
  const envIps = appSettings?.excluded_anonymous_ips_env ?? []
  const currentClientIp = appSettings?.current_client_ip ?? ''

  const [draftIps, setDraftIps] = useState<string[]>(savedIps)
  const [inputValue, setInputValue] = useState('')
  const [saving, setSaving] = useState(false)
  const [localError, setLocalError] = useState<string | null>(null)

  useEffect(() => {
    setDraftIps(appSettings?.excluded_anonymous_ips ?? [])
  }, [appSettings?.excluded_anonymous_ips])

  const dirty = useMemo(() => {
    if (draftIps.length !== savedIps.length) return true
    return draftIps.some((ip, index) => ip !== savedIps[index])
  }, [draftIps, savedIps])

  const currentIpIsValid = isValidIpOrCidr(currentClientIp)
  const currentIpAlreadyListed =
    currentIpIsValid && (draftIps.includes(currentClientIp) || envIps.includes(currentClientIp))

  const addIp = (value: string) => {
    const trimmed = value.trim()
    if (!trimmed) {
      setLocalError('Enter an IP address or CIDR range.')
      return
    }
    if (!isValidIpOrCidr(trimmed)) {
      setLocalError(`Invalid IP or CIDR: ${trimmed}`)
      return
    }
    if (draftIps.includes(trimmed)) {
      setLocalError(`${trimmed} is already in the list.`)
      return
    }
    setDraftIps(prev => [...prev, trimmed])
    setInputValue('')
    setLocalError(null)
  }

  const persistIps = async (ips: string[]) => {
    setSaving(true)
    setLocalError(null)
    try {
      await updateExcludedAnonymousIps(ips)
      await fetchAppSettings()
    } catch (err) {
      logger.error('Error saving excluded anonymous IPs:', err)
      const message = err instanceof Error ? err.message : 'Failed to save excluded IPs'
      setLocalError(message)
      setError(message)
    } finally {
      setSaving(false)
    }
  }

  const handleAddCurrentIp = async () => {
    if (!currentIpIsValid) {
      setLocalError('Current IP could not be detected as a valid address.')
      return
    }
    if (currentIpAlreadyListed) {
      setLocalError(`${currentClientIp} is already excluded.`)
      return
    }
    const next = [...draftIps, currentClientIp]
    setDraftIps(next)
    await persistIps(next)
  }

  return (
    <div className="admin-stats excluded-anonymous-ips-card" data-testid="excluded-anonymous-ips">
      <h2>Excluded IPs for anonymous logging</h2>
      <p className="excluded-anonymous-ips-help">
        Anonymous comparisons from these addresses are omitted from usage logs and Visitor
        Analytics. Authenticated comparisons are still logged. Cellular IPs can change, so CIDR
        ranges are supported.
      </p>

      <div className="excluded-anonymous-ips-current">
        <span>
          Current detected IP:{' '}
          <strong data-testid="current-client-ip">{currentClientIp || 'unknown'}</strong>
        </span>
        <button
          type="button"
          className="search-btn"
          onClick={() => {
            void handleAddCurrentIp()
          }}
          disabled={saving || !currentIpIsValid || currentIpAlreadyListed}
        >
          Add my current IP
        </button>
      </div>

      {envIps.length > 0 && (
        <div className="excluded-anonymous-ips-env" data-testid="excluded-anonymous-ips-env">
          <h3>Also excluded from ANONYMOUS_LOG_EXCLUDED_IPS</h3>
          <ul>
            {envIps.map(ip => (
              <li key={ip}>
                <code>{ip}</code>
              </li>
            ))}
          </ul>
          <p>These environment entries are read-only. Change them in the server environment.</p>
        </div>
      )}

      <ul className="excluded-anonymous-ips-list" data-testid="excluded-anonymous-ips-list">
        {draftIps.length === 0 ? (
          <li className="excluded-anonymous-ips-empty">No admin-configured IPs yet.</li>
        ) : (
          draftIps.map(ip => (
            <li key={ip}>
              <code>{ip}</code>
              <button
                type="button"
                className="delete-btn"
                onClick={() => setDraftIps(prev => prev.filter(item => item !== ip))}
                aria-label={`Remove ${ip}`}
              >
                Remove
              </button>
            </li>
          ))
        )}
      </ul>

      <div className="excluded-anonymous-ips-add-row">
        <input
          type="text"
          value={inputValue}
          onChange={e => setInputValue(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              e.preventDefault()
              addIp(inputValue)
            }
          }}
          placeholder="Add IP or CIDR, e.g. 203.0.113.10 or 198.51.100.0/24"
          aria-label="IP address or CIDR to exclude"
          className="search-input"
        />
        <button type="button" className="search-btn" onClick={() => addIp(inputValue)}>
          Add
        </button>
        <button
          type="button"
          className="create-user-btn"
          onClick={() => {
            void persistIps(draftIps)
          }}
          disabled={saving || !dirty}
        >
          {saving ? 'Saving…' : 'Save excluded IPs'}
        </button>
      </div>

      {localError && (
        <p className="excluded-anonymous-ips-error" role="alert">
          {localError}
        </p>
      )}
    </div>
  )
}

export default ExcludedAnonymousIpsControl
