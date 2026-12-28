import { useId, useLayoutEffect, useRef, useState } from "react"
import { ArrowUpRight, Check, KeyRound, X } from "lucide-react"
import { Button, Input } from "./Controls"

const fallbackKey = "traca.autoCrossref.v1"

export function loadFallback() {
  try {
    return window.localStorage.getItem(fallbackKey) !== "off"
  } catch {
    return true
  }
}

export function SearchSettings({
  t,
  keyStatus,
  reloadKey,
  apply,
  automatic,
  setAutomatic,
  close,
  retryOpenAlex,
}) {
  const [draft, setDraft] = useState(null)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState("")
  const active = keyStatus === "saved"
  const configured = active && draft === null
  const loading = keyStatus === "loading"
  const statusError = {
    unavailable: "keyUnavailable",
    restart: "keyRestart",
    forbidden: "keyForbidden",
  }[keyStatus]
  const dialog = useRef(null)
  const backdropPress = useRef(false)
  const heading = useId()
  const field = useId()
  function edit(value) {
    setDraft(value)
    setFailure("")
  }
  async function commit(key) {
    if (busy) return
    setBusy(true)
    setFailure("")
    try {
      await apply(key)
      setDraft(null)
    } catch {
      setFailure(key ? "keySaveFailed" : "keyRemoveFailed")
    } finally {
      setBusy(false)
    }
  }
  useLayoutEffect(() => {
    const modal = dialog.current
    const opener = modal.ownerDocument.activeElement
    modal.showModal()
    return () => {
      modal.close()
      // Saving the first key removes the setup tip that opened the dialog.
      if (!opener?.isConnected) {
        modal
          .closest(".stage")
          ?.querySelector('.bar [aria-haspopup="dialog"]')
          ?.focus({ preventScroll: true })
      }
    }
  }, [])
  useLayoutEffect(() => {
    dialog.current
      .querySelector(".settings-key input, .key-actions button, .settings-credential button")
      ?.focus({ preventScroll: true })
  }, [configured, keyStatus, busy])
  return (
    <dialog
      ref={dialog}
      className="search-settings"
      aria-labelledby={heading}
      onKeyDown={(event) => event.stopPropagation()}
      onCancel={(event) => {
        event.preventDefault()
        if (!busy) close()
      }}
      onPointerDown={(event) => {
        backdropPress.current = event.target === event.currentTarget
      }}
      onClick={(event) => {
        if (!busy && backdropPress.current && event.target === event.currentTarget) close()
      }}
    >
      <div className="settings-body">
        <div className="flex items-center gap-2">
          <KeyRound size={18} aria-hidden="true" />
          <h2 id={heading} className="text-lg font-semibold">
            {t("settings")}
          </h2>
          <Button
            variant="ghost"
            className="ml-auto"
            size="icon-sm"
            onClick={close}
            disabled={busy}
            aria-label={t("close")}
          >
            <X />
          </Button>
        </div>
        <div className="settings-credential" aria-busy={busy || loading}>
          {loading || statusError ? (
            <div className="configured-key">
              <span className="font-medium">OpenAlex API Key</span>
              {loading ? (
                <span className="ml-auto text-muted-foreground" role="status">
                  {t("keyLoading")}
                </span>
              ) : (
                <Button variant="outline" className="ml-auto" size="sm" onClick={reloadKey}>
                  {t("retry")}
                </Button>
              )}
            </div>
          ) : configured ? (
            <div className="configured-key">
              <div className="flex items-center gap-2 font-medium">
                OpenAlex API Key
                <span className="key-status" role="status">
                  <Check size={14} aria-hidden="true" />
                  {t("keyActive")}
                </span>
              </div>
              <div className="key-actions">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => edit("")}
                >
                  {t("changeKey")}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  onClick={() => commit("")}
                >
                  {t(busy ? "removingKey" : "remove")}
                </Button>
              </div>
            </div>
          ) : (
            <form
              onSubmit={(event) => {
                event.preventDefault()
                if (!draft?.trim()) return
                commit(draft.trim())
              }}
            >
              <div className="flex items-center flex-wrap gap-2 mb-2">
                <label htmlFor={field} className="font-medium">
                  OpenAlex API Key
                </label>
                <a
                  className="ml-auto text-primary inline-flex items-center gap-1 hover:underline"
                  href="https://openalex.org/settings/api-key"
                  target="_blank"
                  rel="noreferrer noopener"
                >
                  {t("getKey")}
                  <ArrowUpRight size={14} />
                </a>
              </div>
              <div className="settings-key">
                <Input
                  id={field}
                  type="password"
                  disabled={busy}
                  value={draft ?? ""}
                  placeholder={t(active ? "replaceKey" : "enterKey")}
                  onChange={(event) => edit(event.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={512}
                  pattern="[!-~]+"
                />
                <Button type="submit" disabled={busy || !draft?.trim()}>
                  {t(busy ? "savingKey" : "saveKey")}
                </Button>
                {active && (
                  <Button type="button" variant="ghost" disabled={busy} onClick={() => edit(null)}>
                    {t("cancel")}
                  </Button>
                )}
              </div>
            </form>
          )}
          {(failure || statusError) && <p role="alert">{t(failure || statusError)}</p>}
        </div>
        <label className="settings-fallback flex gap-2.5 items-start cursor-pointer">
          <input
            type="checkbox"
            aria-description={t("autoScope")}
            className="size-4 mt-0.5 accent-primary shrink-0"
            checked={automatic}
            onChange={(event) => {
              const next = event.target.checked
              setAutomatic(next)
              try {
                window.localStorage.setItem(fallbackKey, next ? "on" : "off")
              } catch {
                // Panel-only setting when the host blocks storage.
              }
            }}
          />
          <span title={t("autoScope")}>{t("autoCrossref")}</span>
        </label>
        {retryOpenAlex && (
          <Button
            variant="outline"
            size="sm"
            className="justify-self-start"
            disabled={busy || loading}
            onClick={retryOpenAlex}
          >
            {t("retryOpenAlex")}
          </Button>
        )}
      </div>
    </dialog>
  )
}
