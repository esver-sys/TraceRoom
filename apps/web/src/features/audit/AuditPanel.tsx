import { AlertCircle, AlertTriangle, CheckCircle2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { issueText } from '../../i18n/scene.js'
import { useStudioStore } from '../../store/use-studio-store.js'

export function AuditPanel() {
  const { t } = useTranslation()
  const { doc, issues, audit, inspectIssue } = useStudioStore()
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-[#2E2B26]">{t('leftSidebar.checks')}</span>
        <span className="text-[11px] text-[#7D756A]">
          {t('leftSidebar.records', { total: issues.length })}
        </span>
      </div>

      {issues.length === 0 ? (
        <div className="rounded-lg border border-[#C5DDD3] bg-[#F1F8F5] p-3 flex items-center gap-2 text-xs text-[#2F6F5B]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{t('leftSidebar.clear')}</span>
        </div>
      ) : (
        <div className="space-y-2">
          {issues.map((issue, idx) => {
            const { message, suggestion } = issueText(issue, doc)
            const active = audit?.issue === issue
            const repair = active ? audit.repair : undefined
            return (
              <div
                key={`${issue.code}-${idx}`}
                className={`rounded-lg border p-2.5 text-xs space-y-1 ${active ? 'ring-1 ring-current' : ''} ${
                  issue.severity === 'error'
                    ? 'border-[#E6B8B8] bg-[#FDF2F2] text-[#8E2B2B]'
                    : 'border-[#E9D3A3] bg-[#FDF9EC] text-[#7C5310]'
                }`}
              >
                <button
                  className="w-full cursor-pointer text-left space-y-1 hover:underline"
                  title={t('audit.locate')}
                  aria-pressed={active}
                  type="button"
                  onClick={() => inspectIssue(issue)}
                >
                  <div className="flex items-start gap-1.5 font-medium">
                    {issue.severity === 'error' ? (
                      <AlertCircle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                    ) : (
                      <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                    )}
                    <span>{message}</span>
                  </div>
                  {suggestion && <p className="text-[11px] opacity-85 pl-5">{suggestion}</p>}
                </button>
                {issue.severity === 'error' && (
                  <button
                    type="button"
                    onClick={() => inspectIssue(issue, true)}
                    className="ml-5 mt-1.5 rounded-md border border-current px-2 py-1 text-[11px] font-medium hover:bg-white"
                  >
                    {t('audit.preview')}
                  </button>
                )}
                {repair && 'reason' in repair && (
                  <output className="block pl-5 pt-1 text-[11px]">
                    {t(`audit.${repair.reason}`)}
                  </output>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
