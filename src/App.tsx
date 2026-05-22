import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import './App.css'
import { floorplanToDxf } from './domain/dxfExport'
import {
  applyIterationToAnswers,
  examplePrompt,
  formatFeet,
  generateFloorplan,
  getRoomSchedule,
  labelFitsObject,
  textScaleForObject,
  type AnswerMap,
  type ContextQuestion,
  type Floorplan,
  type PlanObject,
  type QuestionId,
} from './domain/floorplan'
import {
  dimensionsVisibleInView,
  drawingViews,
  objectVisibleInView,
  type DrawingView,
} from './domain/planInsights'
import type {
  AgentClarification,
  AuthResponse,
  AuthSessionResponse,
  AuthUser,
  GenerateApiResponse,
  IterateApiResponse,
  ProjectSnapshotResponse,
  ProjectSummary,
  ProjectsResponse,
} from './domain/api'
import type { AiGenerateResponse } from './domain/orchestration'
import { useSpeechRecognition } from './hooks/useSpeechRecognition'

type ThemeMode = 'light' | 'dark'
type AppMode = 'chat' | 'plan'
type AuthMode = 'login' | 'signup'
type MessageRole = 'assistant' | 'user' | 'system'

type ThreadMessage = {
  id: string
  role: MessageRole
  content: string
}

const offlinePlannerMessage = 'AI helper offline. Using the local deterministic planner.'
const offlineEditMessage = 'AI helper offline. I updated the local deterministic plan.'
const initialPlannerStatus = 'Describe the floor plan you want to build.'

function initialTheme(): ThemeMode {
  const stored = window.localStorage.getItem('cad-theme')
  if (stored === 'light' || stored === 'dark') {
    return stored
  }

  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

async function apiRequest<T>(input: string, init?: RequestInit): Promise<T> {
  const response = await fetch(input, {
    credentials: 'include',
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  })

  if (response.status === 204) {
    return undefined as T
  }

  const payload = (await response.json().catch(() => null)) as
    | { error?: { message?: string } }
    | null

  if (!response.ok) {
    throw new Error(payload?.error?.message || `Request failed with ${response.status}`)
  }

  return payload as T
}

function mergeProjectSummary(projects: ProjectSummary[], next: ProjectSummary): ProjectSummary[] {
  return [next, ...projects.filter((project) => project.id !== next.id)]
}

function App() {
  const [authState, setAuthState] = useState<'loading' | 'guest' | 'authenticated'>('loading')
  const [authMode, setAuthMode] = useState<AuthMode>('login')
  const [authEmail, setAuthEmail] = useState('')
  const [authPassword, setAuthPassword] = useState('')
  const [authError, setAuthError] = useState('')
  const [authPending, setAuthPending] = useState(false)
  const [user, setUser] = useState<AuthUser | null>(null)
  const [projects, setProjects] = useState<ProjectSummary[]>([])
  const [currentProjectId, setCurrentProjectId] = useState<string | null>(null)
  const [submittedPrompt, setSubmittedPrompt] = useState('')
  const [composerValue, setComposerValue] = useState('')
  const [answers, setAnswers] = useState<AnswerMap>({})
  const [agentClarifications, setAgentClarifications] = useState<AgentClarification[]>([])
  const [iterationHistory, setIterationHistory] = useState<string[]>([])
  const [drawingView, setDrawingView] = useState<DrawingView>('complete')
  const [theme, setTheme] = useState<ThemeMode>(initialTheme)
  const [mode, setMode] = useState<AppMode>('chat')
  const [questionDraft, setQuestionDraft] = useState('')
  const [selectedObjectId, setSelectedObjectId] = useState('')
  const [aiResult, setAiResult] = useState<AiGenerateResponse | null>(null)
  const [aiStatus, setAiStatus] = useState(initialPlannerStatus)
  const [aiWarning, setAiWarning] = useState('')
  const [isPlanning, setIsPlanning] = useState(false)
  const skipNextGenerate = useRef(false)
  const currentProjectIdRef = useRef<string | null>(null)

  const handleSpeechText = useCallback((text: string) => setComposerValue(text), [])
  const speech = useSpeechRecognition(handleSpeechText)

  const effectivePrompt = useMemo(
    () => withClarifications(submittedPrompt, agentClarifications),
    [agentClarifications, submittedPrompt],
  )

  const localPlan = useMemo(
    () => (effectivePrompt.trim() ? generateFloorplan(effectivePrompt, answers) : null),
    [effectivePrompt, answers],
  )
  const plan = aiResult?.plan ?? localPlan
  const ready = Boolean(plan && plan.intent.missingRequired.length === 0)
  const activeLocalQuestion = plan?.intent.missingRequired[0] ?? null
  const activeAgentQuestion =
    !activeLocalQuestion && ready && aiResult?.source === 'openrouter' && aiResult.questions.length > 0
      ? aiResult.questions[0]
      : null
  const roomSchedule = useMemo(() => (plan ? getRoomSchedule(plan) : []), [plan])
  const dxfContents = useMemo(() => (ready && plan ? floorplanToDxf(plan) : ''), [plan, ready])
  const dxfDownload = useMemo(
    () =>
      currentProjectId
        ? `/api/projects/${currentProjectId}/exports/dxf`
        : ready && dxfContents
          ? toDataUrl('application/dxf', dxfContents)
          : '',
    [currentProjectId, dxfContents, ready],
  )
  const jsonDownload = useMemo(
    () =>
      currentProjectId
        ? `/api/projects/${currentProjectId}/exports/json`
        : plan
          ? toDataUrl('application/json', JSON.stringify(plan, null, 2))
          : '',
    [currentProjectId, plan],
  )

  const selectedObject = useMemo(() => {
    if (!plan) {
      return null
    }

    return (
      plan.objects.find((object) => object.id === selectedObjectId) ??
      plan.objects.find((object) => object.id !== 'room') ??
      plan.objects[0] ??
      null
    )
  }, [plan, selectedObjectId])

  const threadMessages = useMemo(
    () =>
      buildThreadMessages({
        submittedPrompt,
        plan,
        ready,
        activeLocalQuestion,
        activeAgentQuestion,
        roomScheduleLength: roomSchedule.filter((room) => room.id !== 'house').length,
        iterationHistory,
        agentClarifications,
        aiWarning,
        aiSummary: aiResult?.summary,
      }),
    [
      activeAgentQuestion,
      activeLocalQuestion,
      agentClarifications,
      aiResult?.summary,
      aiWarning,
      iterationHistory,
      plan,
      ready,
      roomSchedule,
      submittedPrompt,
    ],
  )

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    window.localStorage.setItem('cad-theme', theme)
  }, [theme])

  useEffect(() => {
    currentProjectIdRef.current = currentProjectId
  }, [currentProjectId])

  const resetWorkspace = useCallback(() => {
    setCurrentProjectId(null)
    setSubmittedPrompt('')
    setComposerValue('')
    setAnswers({})
    setAgentClarifications([])
    setIterationHistory([])
    setAiResult(null)
    setAiStatus(initialPlannerStatus)
    setAiWarning('')
    setQuestionDraft('')
    setMode('chat')
    setDrawingView('complete')
  }, [])

  const loadProjects = useCallback(async () => {
    const data = await apiRequest<ProjectsResponse>('/api/projects', { method: 'GET' })
    setProjects(data.projects)
  }, [])

  const loadProject = useCallback(async (projectId: string) => {
    setAiStatus('Loading project...')
    const snapshot = await apiRequest<ProjectSnapshotResponse>(`/api/projects/${projectId}`, {
      method: 'GET',
    })

    setCurrentProjectId(snapshot.project.id)
    if (!snapshot.version) {
      setSubmittedPrompt('')
      setAnswers({})
      setAgentClarifications([])
      setIterationHistory([])
      setAiResult(null)
      setAiWarning('')
      setAiStatus('Project loaded. Start the first request.')
      setMode('chat')
      setComposerValue('')
      return
    }

    setSubmittedPrompt(snapshot.version.prompt)
    setAnswers(snapshot.version.answers)
    setAgentClarifications(snapshot.version.clarifications)
    setIterationHistory(snapshot.version.command ? [snapshot.version.command] : [])
    setAiResult(snapshot.version.result)
    setAiWarning(snapshot.version.result.warning ?? '')
    setAiStatus(snapshot.project.lastSummary || snapshot.version.result.summary || 'Project loaded.')
    setQuestionDraft('')
    setComposerValue('')
    setMode('chat')
  }, [])

  useEffect(() => {
    void (async () => {
      try {
        const session = await apiRequest<AuthSessionResponse>('/api/auth/session', { method: 'GET' })
        if (!session.authenticated) {
          setAuthState('guest')
          return
        }

        setUser(session.user)
        setAuthState('authenticated')
        await loadProjects()
      } catch (error) {
        setAuthError(error instanceof Error ? error.message : 'Unable to reach the API.')
        setAuthState('guest')
      }
    })()
  }, [loadProjects])

  useEffect(() => {
    if (!activeLocalQuestion) {
      setQuestionDraft('')
      return
    }

    setQuestionDraft(activeLocalQuestion.answer)
  }, [activeLocalQuestion])

  useEffect(() => {
    if (activeAgentQuestion) {
      setQuestionDraft('')
    }
  }, [activeAgentQuestion])

  useEffect(() => {
    if (!plan) {
      setSelectedObjectId('')
      return
    }

    if (!plan.objects.some((object) => object.id === selectedObjectId)) {
      const fallback =
        plan.objects.find((object) => object.id !== 'room')?.id ??
        plan.objects[0]?.id ??
        ''
      setSelectedObjectId(fallback)
    }
  }, [plan, selectedObjectId])

  useEffect(() => {
    if (!ready && mode === 'plan') {
      setMode('chat')
    }
  }, [mode, ready])

  useEffect(() => {
    if (!submittedPrompt.trim()) {
      setAiResult(null)
      setAiStatus(initialPlannerStatus)
      setAiWarning('')
      setIsPlanning(false)
      return
    }

    if (authState !== 'authenticated') {
      return
    }

    if (skipNextGenerate.current) {
      skipNextGenerate.current = false
      return
    }

    const controller = new AbortController()
    const timeout = window.setTimeout(async () => {
      setIsPlanning(true)
      setAiResult(null)
      setAiStatus('Planning the request...')

      try {
        const result = await apiRequest<GenerateApiResponse>('/api/ai/generate', {
          method: 'POST',
          body: JSON.stringify({
            prompt: submittedPrompt,
            answers,
            clarifications: agentClarifications,
            projectId: currentProjectIdRef.current ?? undefined,
          }),
          signal: controller.signal,
        })

        setAiResult(result)
        setCurrentProjectId(result.project.id)
        setProjects((current) => mergeProjectSummary(current, result.project))
        setAiWarning(result.warning ?? '')
        setAiStatus(
          result.source === 'openrouter'
            ? 'Request understood. Drawing stays deterministic.'
            : 'Using the local deterministic planner.',
        )
      } catch {
        if (!controller.signal.aborted) {
          setAiResult(null)
          setAiWarning('')
          setAiStatus(offlinePlannerMessage)
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsPlanning(false)
        }
      }
    }, 650)

    return () => {
      controller.abort()
      window.clearTimeout(timeout)
    }
  }, [agentClarifications, answers, authState, submittedPrompt])

  const toggleTheme = useCallback(() => {
    setTheme((current) => (current === 'light' ? 'dark' : 'light'))
  }, [])

  const updateAnswer = useCallback((id: QuestionId, value: string) => {
    setAnswers((current) => ({ ...current, [id]: value }))
  }, [])

  const submitPrompt = useCallback((value: string) => {
    const nextPrompt = value.trim()
    if (!nextPrompt) {
      return
    }

    setSubmittedPrompt(nextPrompt)
    setCurrentProjectId(null)
    setAnswers({})
    setAgentClarifications([])
    setIterationHistory([])
    setAiResult(null)
    setAiWarning('')
    setAiStatus('Planning the request...')
    setIsPlanning(true)
    setMode('chat')
    setComposerValue('')
    speech.clearTranscript()
  }, [speech])

  const applyIteration = useCallback(
    async (command: string) => {
      if (!plan || !command.trim()) {
        return
      }

      if (!currentProjectId) {
        setAiStatus('Generate the plan once before updating it.')
        return
      }

      setIsPlanning(true)
      setAiStatus('Updating the plan...')

      try {
        const result = await apiRequest<IterateApiResponse>('/api/ai/iterate', {
          method: 'POST',
          body: JSON.stringify({
            command,
            projectId: currentProjectId,
            currentSceneGraph: aiResult?.sceneGraph,
            currentPlan: plan,
          }),
        })

        setAiResult({
          source: result.source,
          summary: result.summary,
          assumptions: [],
          questions: [],
          sceneGraph: result.sceneGraph,
          plan: result.plan,
          tasks: result.tasks,
          diagnostics: result.diagnostics,
          dxf: result.dxf,
          warning: result.warning,
        })
        setProjects((current) => mergeProjectSummary(current, result.project))
        setAiWarning(result.warning ?? '')
        setAiStatus(
          result.source === 'openrouter'
            ? 'Change applied. Geometry regenerated.'
            : 'Change applied with the local deterministic planner.',
        )
      } catch {
        setAiWarning('')
        setAiStatus(offlineEditMessage)
      } finally {
        setIsPlanning(false)
      }

      skipNextGenerate.current = true
      setAnswers((current) => applyIterationToAnswers(command, current))
      setIterationHistory((current) => [...current, command].slice(-6))
      setComposerValue('')
      setMode('chat')
    },
    [aiResult?.sceneGraph, currentProjectId, plan],
  )

  const submitComposer = useCallback(() => {
    const value = composerValue.trim()
    if (!value) {
      return
    }

    if (!submittedPrompt.trim() || !ready) {
      submitPrompt(value)
      return
    }

    void applyIteration(value)
  }, [applyIteration, composerValue, ready, submitPrompt, submittedPrompt])

  const answerQuestion = useCallback(() => {
    const value = questionDraft.trim()
    if (!value) {
      return
    }

    if (activeLocalQuestion) {
      updateAnswer(activeLocalQuestion.id, value)
      setQuestionDraft('')
      return
    }

    if (activeAgentQuestion) {
      setAiResult(null)
      setIsPlanning(true)
      setAgentClarifications((current) => [...current, { question: activeAgentQuestion, answer: value }])
      setAiStatus('Refining the plan with your clarification...')
      setQuestionDraft('')
    }
  }, [activeAgentQuestion, activeLocalQuestion, questionDraft, updateAnswer])

  const planStats = useMemo(() => {
    if (!plan) {
      return null
    }

    return {
      roomCount: roomSchedule.filter((room) => room.id !== 'house').length,
      doorCount: plan.objects.filter((object) => object.type === 'door').length,
      windowCount: plan.objects.filter((object) => object.type === 'window').length,
    }
  }, [plan, roomSchedule])

  const statusText = !submittedPrompt.trim()
    ? 'Ready to start'
    : isPlanning
      ? 'Planning'
      : ready
        ? 'Plan ready'
        : 'Need details'

  const submitAuth = useCallback(async () => {
    setAuthPending(true)
    setAuthError('')

    try {
      const path = authMode === 'login' ? '/api/auth/login' : '/api/auth/signup'
      const authResponse = await apiRequest<AuthResponse>(path, {
        method: 'POST',
        body: JSON.stringify({
          email: authEmail,
          password: authPassword,
        }),
      })
      const projectList = await apiRequest<ProjectsResponse>('/api/projects', { method: 'GET' })

      setUser(authResponse.user)
      setProjects(projectList.projects)
      setAuthState('authenticated')
      setAuthPassword('')
      resetWorkspace()
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'Authentication failed.')
    } finally {
      setAuthPending(false)
    }
  }, [authEmail, authMode, authPassword, resetWorkspace])

  const logout = useCallback(async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' })
    } finally {
      setUser(null)
      setProjects([])
      setAuthState('guest')
      setAuthEmail('')
      setAuthPassword('')
      resetWorkspace()
    }
  }, [resetWorkspace])

  if (authState === 'loading') {
    return (
      <main className="auth-shell">
        <section className="auth-card">
          <p className="eyebrow">Starting</p>
          <h2>Checking your session</h2>
          <p className="lead">Loading the planner workspace.</p>
        </section>
      </main>
    )
  }

  if (authState === 'guest') {
    return (
      <AuthScreen
        mode={authMode}
        email={authEmail}
        password={authPassword}
        error={authError}
        pending={authPending}
        onModeChange={setAuthMode}
        onEmailChange={setAuthEmail}
        onPasswordChange={setAuthPassword}
        onSubmit={() => void submitAuth()}
      />
    )
  }

  return (
    <main className="app-shell">
      <header className="app-header">
        <div className="app-brand">
          <span className="brand-mark">A</span>
          <div>
            <p className="eyebrow">AutoCAD planner</p>
            <h1>Chat-first floorplan studio</h1>
          </div>
        </div>

        <div className="header-actions">
          {user && <span className="user-pill">{user.email}</span>}
          <span className={`status-badge ${ready ? 'ready' : submittedPrompt ? 'review' : ''}`}>
            {statusText}
          </span>
          {ready && (
            <button
              type="button"
              className={mode === 'plan' ? 'ghost active' : 'ghost'}
              onClick={() => setMode((current) => (current === 'chat' ? 'plan' : 'chat'))}
            >
              {mode === 'plan' ? 'Back to chat' : 'View plan'}
            </button>
          )}
          <button type="button" className="ghost" onClick={resetWorkspace}>
            New plan
          </button>
          <button
            type="button"
            className="ghost"
            onClick={toggleTheme}
            aria-pressed={theme === 'dark'}
          >
            {theme === 'dark' ? 'Light' : 'Dark'}
          </button>
          <button type="button" className="ghost" onClick={() => void logout()}>
            Log out
          </button>
        </div>
      </header>

      <ProjectStrip
        projects={projects}
        currentProjectId={currentProjectId}
        onSelectProject={(projectId) => void loadProject(projectId)}
      />

      <section className="workspace">
        {mode === 'plan' && plan && ready ? (
          <PlanWorkspace
            plan={plan}
            drawingView={drawingView}
            onDrawingViewChange={setDrawingView}
            selectedObject={selectedObject}
            selectedObjectId={selectedObjectId}
            onSelectObject={setSelectedObjectId}
            dxfDownload={dxfDownload}
            jsonDownload={jsonDownload}
            threadMessages={threadMessages}
            planStats={planStats}
          />
        ) : (
          <ChatWorkspace
            hasPrompt={Boolean(submittedPrompt.trim())}
            submittedPrompt={submittedPrompt}
            messages={threadMessages}
            planStats={planStats}
            activeQuestionLabel={activeLocalQuestion ? plainQuestionLabel(activeLocalQuestion) : activeAgentQuestion}
            aiStatus={aiStatus}
            onUseTemplate={submitPrompt}
          />
        )}
      </section>

      {mode === 'chat' && (activeLocalQuestion || activeAgentQuestion) && (
        <QuestionSheet
          title={activeLocalQuestion ? plainQuestionLabel(activeLocalQuestion) : activeAgentQuestion ?? ''}
          help={activeLocalQuestion ? plainQuestionHelp(activeLocalQuestion) : 'This will refine the plan before the next pass.'}
          required={Boolean(activeLocalQuestion)}
          draft={questionDraft}
          onDraftChange={setQuestionDraft}
          onSubmit={answerQuestion}
          remainingCount={activeLocalQuestion ? plan?.intent.missingRequired.length ?? 1 : aiResult?.questions.length ?? 1}
        />
      )}

      <footer className="composer-shell">
        <div className="composer-frame">
          <textarea
            value={composerValue}
            onChange={(event) => setComposerValue(event.target.value)}
            rows={2}
            className="composer-input"
            placeholder={composerPlaceholder(Boolean(submittedPrompt.trim()), ready)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault()
                submitComposer()
              }
            }}
          />

          <div className="composer-actions">
            <div className="composer-tools">
              <button
                type="button"
                className="ghost"
                onClick={() => (speech.listening ? speech.stop() : speech.start())}
              >
                {speech.listening ? 'Stop voice' : 'Use voice'}
              </button>
              {!submittedPrompt.trim() && (
                <button type="button" className="ghost" onClick={() => submitPrompt(examplePrompt)}>
                  Try example
                </button>
              )}
            </div>

            <button type="button" className="primary" onClick={submitComposer}>
              {!submittedPrompt.trim() || !ready ? 'Generate plan' : 'Update plan'}
            </button>
          </div>

          <div className="composer-meta">
            <span>{aiStatus}</span>
            {speech.error && <span className="warning-text">{speech.error}</span>}
            {aiWarning && <span className="warning-text">{aiWarning}</span>}
          </div>
        </div>
      </footer>
    </main>
  )
}

function AuthScreen({
  mode,
  email,
  password,
  error,
  pending,
  onModeChange,
  onEmailChange,
  onPasswordChange,
  onSubmit,
}: {
  mode: AuthMode
  email: string
  password: string
  error: string
  pending: boolean
  onModeChange: (mode: AuthMode) => void
  onEmailChange: (value: string) => void
  onPasswordChange: (value: string) => void
  onSubmit: () => void
}) {
  return (
    <main className="auth-shell">
      <section className="auth-card">
        <div className="auth-copy">
          <p className="eyebrow">Private workspace</p>
          <h2>Sign in to build and save plans</h2>
          <p className="lead">
            Plans, exports, and project history now stay behind user accounts.
          </p>
        </div>

        <div className="auth-toggle">
          <button
            type="button"
            className={mode === 'login' ? 'ghost active' : 'ghost'}
            onClick={() => onModeChange('login')}
          >
            Log in
          </button>
          <button
            type="button"
            className={mode === 'signup' ? 'ghost active' : 'ghost'}
            onClick={() => onModeChange('signup')}
          >
            Sign up
          </button>
        </div>

        <div className="auth-form">
          <label>
            <span className="summary-label">Email</span>
            <input
              value={email}
              onChange={(event) => onEmailChange(event.target.value)}
              placeholder="you@company.com"
              autoComplete="email"
            />
          </label>

          <label>
            <span className="summary-label">Password</span>
            <input
              value={password}
              onChange={(event) => onPasswordChange(event.target.value)}
              placeholder="At least 10 characters"
              type="password"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  onSubmit()
                }
              }}
            />
          </label>

          <button type="button" className="primary" onClick={onSubmit} disabled={pending}>
            {pending ? 'Working...' : mode === 'login' ? 'Log in' : 'Create account'}
          </button>
        </div>

        {error && <p className="warning-text">{error}</p>}
      </section>
    </main>
  )
}

function ProjectStrip({
  projects,
  currentProjectId,
  onSelectProject,
}: {
  projects: ProjectSummary[]
  currentProjectId: string | null
  onSelectProject: (projectId: string) => void
}) {
  if (projects.length === 0) {
    return null
  }

  return (
    <section className="project-strip" aria-label="Saved projects">
      <div className="project-strip-inner">
        {projects.map((project) => (
          <button
            key={project.id}
            type="button"
            className={project.id === currentProjectId ? 'project-chip active' : 'project-chip'}
            onClick={() => onSelectProject(project.id)}
          >
            <span>{project.title}</span>
            <small>{formatProjectTime(project.updatedAt)}</small>
          </button>
        ))}
      </div>
    </section>
  )
}

function ChatWorkspace({
  hasPrompt,
  submittedPrompt,
  messages,
  planStats,
  activeQuestionLabel,
  aiStatus,
  onUseTemplate,
}: {
  hasPrompt: boolean
  submittedPrompt: string
  messages: ThreadMessage[]
  planStats: { roomCount: number; doorCount: number; windowCount: number } | null
  activeQuestionLabel: string | null
  aiStatus: string
  onUseTemplate: (prompt: string) => void
}) {
  if (!hasPrompt) {
    return (
      <div className="chat-stage empty">
        <div className="empty-state">
          <p className="eyebrow">New chat</p>
          <h2>What should we work on in AUTOCAD?</h2>
          <p className="lead">
            Describe the layout in plain words. I will ask only the missing details, one at a
            time.
          </p>
          <TemplateGallery onUseTemplate={onUseTemplate} />
        </div>
      </div>
    )
  }

  return (
    <div className="chat-stage">
      <div className="thread">
        {messages.map((message) => (
          <article key={message.id} className={`message ${message.role}`}>
            <p>{message.content}</p>
          </article>
        ))}
      </div>

      <div className="chat-summary">
        <div>
          <span className="summary-label">Current request</span>
          <p>{submittedPrompt}</p>
        </div>
        {planStats && (
          <div className="summary-metrics">
            <span>{planStats.roomCount} rooms</span>
            <span>{planStats.doorCount} doors</span>
            <span>{planStats.windowCount} windows</span>
          </div>
        )}
        {activeQuestionLabel && (
          <div className="inline-note">
            <span className="summary-label">Next detail</span>
            <p>{activeQuestionLabel}</p>
          </div>
        )}
        {!activeQuestionLabel && <p className="inline-note quiet">{aiStatus}</p>}
      </div>
    </div>
  )
}

function PlanWorkspace({
  plan,
  drawingView,
  onDrawingViewChange,
  selectedObject,
  selectedObjectId,
  onSelectObject,
  dxfDownload,
  jsonDownload,
  threadMessages,
  planStats,
}: {
  plan: Floorplan
  drawingView: DrawingView
  onDrawingViewChange: (view: DrawingView) => void
  selectedObject: PlanObject | null
  selectedObjectId: string
  onSelectObject: (id: string) => void
  dxfDownload: string
  jsonDownload: string
  threadMessages: ThreadMessage[]
  planStats: { roomCount: number; doorCount: number; windowCount: number } | null
}) {
  return (
    <div className="plan-stage">
      <div className="plan-toolbar">
        <div className="view-switcher" aria-label="Drawing views">
          {drawingViews.map((view) => (
            <button
              key={view.id}
              type="button"
              className={drawingView === view.id ? 'ghost active' : 'ghost'}
              onClick={() => onDrawingViewChange(view.id)}
              title={view.description}
            >
              {view.label}
            </button>
          ))}
        </div>

        <div className="plan-actions">
          <a
            className={`download-link ${dxfDownload ? '' : 'disabled'}`}
            href={dxfDownload || undefined}
            download="voice-floorplan.dxf"
            aria-disabled={!dxfDownload}
          >
            Export DXF
          </a>
          <a
            className={`download-link ${jsonDownload ? '' : 'disabled'}`}
            href={jsonDownload || undefined}
            download="voice-floorplan-scene-graph.json"
            aria-disabled={!jsonDownload}
          >
            Export JSON
          </a>
        </div>
      </div>

      <ExportPreview plan={plan} dxfDownload={dxfDownload} jsonDownload={jsonDownload} />

      <div className="history-strip" aria-label="Recent chat context">
        {threadMessages.slice(-4).map((message) => (
          <div key={message.id} className={`history-chip ${message.role}`}>
            <span>{message.role === 'assistant' ? 'Assistant' : message.role === 'user' ? 'You' : 'Note'}</span>
            <p>{message.content}</p>
          </div>
        ))}
      </div>

      <div className="drawing-stage">
        <FloorplanPreview
          plan={plan}
          view={drawingView}
          selectedId={selectedObjectId}
          onSelect={onSelectObject}
        />
      </div>

      <div className="plan-footer">
        <div className="selection-readout">
          <span className="summary-label">Selected</span>
          <p>{selectedObject ? selectedSummary(selectedObject) : 'Select an item in the drawing.'}</p>
        </div>
        {planStats && (
          <div className="summary-metrics">
            <span>{planStats.roomCount} rooms</span>
            <span>{planStats.doorCount} doors</span>
            <span>{planStats.windowCount} windows</span>
          </div>
        )}
      </div>
    </div>
  )
}

const floorplanTemplates = [
  {
    title: '2BHK apartment',
    prompt: 'Create a compact 2 bedroom apartment with 2 bathrooms, an open kitchen, living room, balcony, wardrobes, and clear room dimensions.',
    meta: 'Residential / 850 sq ft',
  },
  {
    title: 'Retail shop',
    prompt: 'Create a small retail store with display shelves, checkout counter, storage room, staff washroom, entry path, and customer circulation space.',
    meta: 'Commercial / 600 sq ft',
  },
  {
    title: 'Startup office',
    prompt: 'Create an office floor plan with 12 desks, 1 meeting room, pantry, reception, quiet booth, storage, and marked doors and windows.',
    meta: 'Workspace / 1200 sq ft',
  },
]

function TemplateGallery({ onUseTemplate }: { onUseTemplate: (prompt: string) => void }) {
  return (
    <div className="template-gallery" aria-label="Floorplan templates">
      {floorplanTemplates.map((template) => (
        <button
          key={template.title}
          type="button"
          className="template-card"
          onClick={() => onUseTemplate(template.prompt)}
        >
          <span className="summary-label">{template.meta}</span>
          <strong>{template.title}</strong>
          <p>{template.prompt}</p>
        </button>
      ))}
    </div>
  )
}

function ExportPreview({
  plan,
  dxfDownload,
  jsonDownload,
}: {
  plan: Floorplan
  dxfDownload: string
  jsonDownload: string
}) {
  const rooms = getRoomSchedule(plan).filter((room) => room.id !== 'house')
  const totalArea = Math.round(
    rooms.reduce((sum, room) => sum + room.width * room.depth, 0),
  )

  return (
    <section className="export-preview" aria-label="Export preview">
      <div>
        <span className="summary-label">Export preview</span>
        <h3>Ready package</h3>
        <p>
          Includes the generated drawing, room schedule, selected view labels, and the raw scene graph for later editing.
        </p>
      </div>
      <div className="export-preview-grid">
        <span>{rooms.length} rooms</span>
        <span>{totalArea.toLocaleString()} sq ft estimated</span>
        <span>{plan.objects.filter((object) => object.type === 'door').length} doors</span>
        <span>{plan.objects.filter((object) => object.type === 'window').length} windows</span>
      </div>
      <div className="plan-actions">
        <a className={`download-link ${dxfDownload ? '' : 'disabled'}`} href={dxfDownload || undefined} download="floorplan-preview.dxf">
          Preview DXF
        </a>
        <a className={`download-link ${jsonDownload ? '' : 'disabled'}`} href={jsonDownload || undefined} download="floorplan-preview.json">
          Preview JSON
        </a>
      </div>
    </section>
  )
}

function QuestionSheet({
  title,
  help,
  required,
  draft,
  onDraftChange,
  onSubmit,
  remainingCount,
}: {
  title: string
  help: string
  required: boolean
  draft: string
  onDraftChange: (value: string) => void
  onSubmit: () => void
  remainingCount: number
}) {
  return (
    <section className="question-sheet" aria-label="Required question">
      <div className="question-sheet-header">
        <span className="summary-label">{required ? 'Required detail' : 'Planning detail'}</span>
        <span className="question-count">{remainingCount} left</span>
      </div>

      <h3>{title}</h3>
      <p>{help}</p>

      <div className="question-form">
        <input
          value={draft}
          onChange={(event) => onDraftChange(event.target.value)}
          placeholder={help}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              onSubmit()
            }
          }}
        />
        <button type="button" className="primary" onClick={onSubmit} disabled={!draft.trim()}>
          Continue
        </button>
      </div>
    </section>
  )
}

function buildThreadMessages({
  submittedPrompt,
  plan,
  ready,
  activeLocalQuestion,
  activeAgentQuestion,
  roomScheduleLength,
  iterationHistory,
  agentClarifications,
  aiWarning,
  aiSummary,
}: {
  submittedPrompt: string
  plan: Floorplan | null
  ready: boolean
  activeLocalQuestion: ContextQuestion | null
  activeAgentQuestion: string | null
  roomScheduleLength: number
  iterationHistory: string[]
  agentClarifications: AgentClarification[]
  aiWarning: string
  aiSummary?: string
}): ThreadMessage[] {
  if (!submittedPrompt.trim()) {
    return []
  }

  const messages: ThreadMessage[] = [
    {
      id: 'user-prompt',
      role: 'user',
      content: submittedPrompt,
    },
  ]

  if (plan) {
    messages.push({
      id: 'assistant-summary',
      role: 'assistant',
      content: aiSummary || summarizeIntent(plan),
    })

    plan.intent.questions
      .filter((question) => question.source === 'user' && question.answer)
      .forEach((question) => {
        messages.push({
          id: `question-${question.id}`,
          role: 'assistant',
          content: plainQuestionLabel(question),
        })
        messages.push({
          id: `answer-${question.id}`,
          role: 'user',
          content: question.answer,
        })
      })

    if (ready) {
      messages.push({
        id: 'assistant-ready',
        role: 'assistant',
        content: activeAgentQuestion
          ? `I have a draft plan with ${roomScheduleLength} rooms and zones. One more planning detail will improve it.`
          : `Plan ready. I placed ${roomScheduleLength} rooms and zones. Open View Plan to inspect it or ask for a change.`,
      })
    } else if (activeLocalQuestion) {
      messages.push({
        id: 'assistant-question-intro',
        role: 'assistant',
        content: `I need one more detail before I can draw this. ${plainQuestionLabel(activeLocalQuestion)}`,
      })
    }
  }

  agentClarifications.forEach((item, index) => {
    messages.push({
      id: `agent-question-${index}`,
      role: 'assistant',
      content: item.question,
    })
    messages.push({
      id: `agent-answer-${index}`,
      role: 'user',
      content: item.answer,
    })
  })

  if (activeAgentQuestion) {
    messages.push({
      id: 'assistant-agent-question',
      role: 'assistant',
      content: activeAgentQuestion,
    })
  }

  iterationHistory.forEach((command, index) => {
    messages.push({
      id: `iteration-user-${index}`,
      role: 'user',
      content: command,
    })
    messages.push({
      id: `iteration-assistant-${index}`,
      role: 'assistant',
      content: `Updated the plan for: ${command}`,
    })
  })

  if (aiWarning) {
    messages.push({
      id: 'system-warning',
      role: 'system',
      content: aiWarning,
    })
  }

  return messages
}

function formatProjectTime(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return 'recent'
  }

  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  })
}

function summarizeIntent(plan: Floorplan): string {
  const context = plan.intent.context
  return `I read this as a ${formatFeet(context.width)} by ${formatFeet(context.depth)} ${context.roomName}. Main entry is on the ${context.entranceSide}, and the main door is on the ${context.doorSide}.`
}

function withClarifications(prompt: string, clarifications: AgentClarification[]): string {
  if (!prompt.trim() || clarifications.length === 0) {
    return prompt
  }

  const clarificationLines = clarifications.map(
    (item) => `- ${item.question}\n  Answer: ${item.answer}`,
  )

  return `${prompt}\n\nPlanning clarifications:\n${clarificationLines.join('\n')}`
}

function composerPlaceholder(hasPrompt: boolean, ready: boolean): string {
  if (!hasPrompt) {
    return 'Describe the layout you want...'
  }

  if (!ready) {
    return 'Type a new request to start over...'
  }

  return 'Ask for a change to the current plan...'
}

function plainQuestionLabel(question: ContextQuestion): string {
  switch (question.id) {
    case 'planFacing':
      return 'Which side should count as north?'
    case 'roomSize':
      return 'What overall size should I use?'
    case 'roomType':
      return 'What kind of space should I plan?'
    case 'entranceSide':
      return 'Which side is the main entrance on?'
    case 'doorSide':
      return 'Which wall should the main door use?'
    case 'windowSide':
      return 'Which side should get the main window?'
    case 'wallThickness':
      return 'How thick should the walls be?'
    case 'clearance':
      return 'How much walking space do you want?'
    default:
      return question.label
  }
}

function plainQuestionHelp(question: ContextQuestion): string {
  switch (question.id) {
    case 'planFacing':
      return 'Example: north on top.'
    case 'roomSize':
      return 'Example: 20 by 30 feet.'
    case 'roomType':
      return 'Example: 3 bedroom house, office, or studio.'
    case 'entranceSide':
      return 'Example: south side.'
    case 'doorSide':
      return 'Example: east wall.'
    case 'windowSide':
      return 'Example: west wall.'
    case 'wallThickness':
      return 'Example: 6 inches.'
    case 'clearance':
      return 'Example: 3 feet.'
    default:
      return question.help
  }
}

function selectedSummary(object: PlanObject): string {
  const size = `${formatFeet(object.width)} x ${formatFeet(object.height)}`
  const side = object.side ? ` on the ${object.side}` : ''
  return `${object.label} • ${size}${side}`
}

function toDataUrl(mimeType: string, contents: string): string {
  return `data:${mimeType};charset=utf-8,${encodeURIComponent(contents)}`
}

function FloorplanPreview({
  plan,
  view,
  selectedId,
  onSelect,
}: {
  plan: Floorplan
  view: DrawingView
  selectedId: string
  onSelect: (id: string) => void
}) {
  const padding = 2.4
  const mapY = (y: number) => plan.intent.context.depth - y
  const viewBox = `${-padding} ${-padding} ${plan.intent.context.width + padding * 2} ${
    plan.intent.context.depth + padding * 2
  }`

  return (
    <svg
      className="floorplan"
      viewBox={viewBox}
      preserveAspectRatio="xMidYMin meet"
      role="img"
      aria-label="Generated floorplan preview"
    >
      <defs>
        <pattern id="grid" width="1" height="1" patternUnits="userSpaceOnUse">
          <path d="M 1 0 L 0 0 0 1" fill="none" stroke="var(--grid-line)" strokeWidth="0.015" />
        </pattern>
      </defs>

      <rect
        x={-padding}
        y={-padding}
        width={plan.intent.context.width + padding * 2}
        height={plan.intent.context.depth + padding * 2}
        fill="url(#grid)"
      />
      <rect
        x={0}
        y={0}
        width={plan.intent.context.width}
        height={plan.intent.context.depth}
        className="room-fill"
      />

      {plan.wallSegments.map((segment) => (
        <line
          key={segment.id}
          className="wall-segment"
          x1={segment.x1}
          y1={mapY(segment.y1)}
          x2={segment.x2}
          y2={mapY(segment.y2)}
        />
      ))}

      {plan.objects
        .filter((object) => objectVisibleInView(object, view))
        .map((object) => (
          <PlanShape
            key={object.id}
            object={object}
            planDepth={plan.intent.context.depth}
            selected={object.id === selectedId}
            onSelect={onSelect}
          />
        ))}

      {dimensionsVisibleInView(view) &&
        plan.dimensions.map((dimension) => {
          const horizontal = dimension.axis === 'horizontal'
          const x1 = horizontal ? dimension.x1 : dimension.x1 + dimension.offset
          const y1 = mapY(horizontal ? dimension.y1 + dimension.offset : dimension.y1)
          const x2 = horizontal ? dimension.x2 : dimension.x2 + dimension.offset
          const y2 = mapY(horizontal ? dimension.y2 + dimension.offset : dimension.y2)
          const labelX = horizontal ? (x1 + x2) / 2 : x1 + 0.35
          const labelY = horizontal ? y1 - 0.35 : (y1 + y2) / 2

          return (
            <g key={dimension.id} className="dimension">
              <line x1={x1} y1={y1} x2={x2} y2={y2} />
              <text x={labelX} y={labelY}>
                {dimension.label}
              </text>
            </g>
          )
        })}

      <g className="compass">
        <line x1={-1.45} y1={0.4} x2={-1.45} y2={1.45} />
        <text x={-1.45} y={0.18}>
          N
        </text>
      </g>
    </svg>
  )
}

function PlanShape({
  object,
  planDepth,
  selected,
  onSelect,
}: {
  object: PlanObject
  planDepth: number
  selected: boolean
  onSelect: (id: string) => void
}) {
  const className = `plan-object ${object.type} ${selected ? 'selected' : ''}`
  const centerX = object.x + object.width / 2
  const centerY = object.y + object.height / 2
  const renderedY = planDepth - object.y - object.height
  const renderedCenterY = planDepth - centerY
  const fits = labelFitsObject(object)
  const textSize = textScaleForObject(object)
  const outside = outsideLabelPosition(object)
  const renderedOutsideY = planDepth - outside.y
  const showLabel = shouldRenderObjectLabel(object)

  return (
    <g className={className} tabIndex={0} onClick={() => onSelect(object.id)} onFocus={() => onSelect(object.id)}>
      <SymbolShape object={object} renderedY={renderedY} centerX={centerX} centerY={renderedCenterY} />

      {showLabel && fits ? (
        <ObjectLabel object={object} x={centerX} y={renderedCenterY} textSize={textSize} />
      ) : showLabel ? (
        <g className="outside-label">
          <line x1={centerX} y1={renderedCenterY} x2={outside.x} y2={renderedOutsideY + 0.1} />
          <text x={outside.x} y={renderedOutsideY} style={{ fontSize: 0.24 }}>
            {object.label}
          </text>
        </g>
      ) : null}
    </g>
  )
}

function shouldRenderObjectLabel(object: PlanObject): boolean {
  return (
    object.type === 'room' ||
    object.type === 'porch' ||
    object.type === 'bed' ||
    object.type === 'sofa' ||
    object.type === 'table'
  )
}

function SymbolShape({
  object,
  renderedY,
  centerX,
  centerY,
}: {
  object: PlanObject
  renderedY: number
  centerX: number
  centerY: number
}) {
  if (object.type === 'room') {
    return <rect x={object.x} y={renderedY} width={object.width} height={object.height} />
  }

  if (object.type === 'door') {
    const horizontal = object.width > object.height
    const radius = horizontal ? object.width : object.height
    const hingeX = object.side === 'east' ? object.x + object.width : object.x
    const hingeY = object.side === 'north' ? renderedY : renderedY + object.height
    const arcEndX = horizontal ? hingeX + radius : hingeX + (object.side === 'east' ? -radius : radius)
    const arcEndY = horizontal ? hingeY + (object.side === 'north' ? radius : -radius) : hingeY
    return (
      <>
        <rect x={object.x} y={renderedY} width={object.width} height={object.height} />
        <path className="door-swing" d={`M ${hingeX} ${hingeY} A ${radius} ${radius} 0 0 1 ${arcEndX} ${arcEndY}`} />
      </>
    )
  }

  if (object.type === 'bed') {
    return (
      <>
        <rect x={object.x} y={renderedY} width={object.width} height={object.height} />
        <rect x={object.x + 0.25} y={renderedY + 0.25} width={object.width * 0.38} height={0.8} />
        <rect x={object.x + object.width * 0.52} y={renderedY + 0.25} width={object.width * 0.38} height={0.8} />
        <line x1={object.x + 0.25} y1={renderedY + 1.3} x2={object.x + object.width - 0.25} y2={renderedY + 1.3} />
      </>
    )
  }

  if (object.type === 'toilet') {
    return (
      <>
        <ellipse cx={centerX} cy={centerY + 0.15} rx={object.width * 0.38} ry={object.height * 0.34} />
        <rect x={object.x + 0.18} y={renderedY + 0.1} width={object.width - 0.36} height={0.35} />
      </>
    )
  }

  if (object.type === 'sink') {
    return (
      <>
        <rect x={object.x} y={renderedY} width={object.width} height={object.height} />
        <ellipse cx={centerX} cy={centerY} rx={object.width * 0.32} ry={object.height * 0.25} />
      </>
    )
  }

  if (object.type === 'shower') {
    return (
      <>
        <rect x={object.x} y={renderedY} width={object.width} height={object.height} />
        <line x1={object.x} y1={renderedY} x2={object.x + object.width} y2={renderedY + object.height} />
        <circle cx={object.x + 0.35} cy={renderedY + 0.35} r={0.18} />
      </>
    )
  }

  if (object.type === 'stove') {
    return (
      <>
        <rect x={object.x} y={renderedY} width={object.width} height={object.height} />
        <circle cx={object.x + 0.32} cy={renderedY + 0.32} r={0.18} />
        <circle cx={object.x + object.width - 0.32} cy={renderedY + 0.32} r={0.18} />
        <circle cx={object.x + 0.32} cy={renderedY + object.height - 0.32} r={0.18} />
        <circle cx={object.x + object.width - 0.32} cy={renderedY + object.height - 0.32} r={0.18} />
      </>
    )
  }

  if (object.type === 'stairs') {
    const steps = Array.from({ length: 7 }, (_, index) => index)
    return (
      <>
        <rect x={object.x} y={renderedY} width={object.width} height={object.height} />
        {steps.map((step) => (
          <line
            key={step}
            x1={object.x}
            y1={renderedY + 0.4 + step * 0.7}
            x2={object.x + object.width}
            y2={renderedY + 0.4 + step * 0.7}
          />
        ))}
      </>
    )
  }

  if (object.type === 'socket') {
    return (
      <>
        <rect x={object.x} y={renderedY} width={object.width} height={object.height} />
        <line x1={object.x} y1={renderedY} x2={object.x + object.width} y2={renderedY + object.height} />
        <line x1={object.x + object.width} y1={renderedY} x2={object.x} y2={renderedY + object.height} />
      </>
    )
  }

  if (object.shape === 'circle') {
    return <circle cx={centerX} cy={centerY} r={object.width / 2} />
  }

  return <rect x={object.x} y={renderedY} width={object.width} height={object.height} />
}

function ObjectLabel({
  object,
  x,
  y,
  textSize,
}: {
  object: PlanObject
  x: number
  y: number
  textSize: number
}) {
  const lines = object.label.split('\n')
  const startY = y - ((lines.length - 1) * textSize) / 2

  return (
    <text x={x} y={startY} style={{ fontSize: textSize }}>
      {lines.map((line, index) => (
        <tspan key={line} x={x} dy={index === 0 ? 0 : textSize * 1.2}>
          {line}
        </tspan>
      ))}
    </text>
  )
}

function outsideLabelPosition(object: PlanObject): { x: number; y: number } {
  if (object.type === 'socket') {
    return {
      x: Math.max(0.35, object.x - 1.15),
      y: object.y - 0.28,
    }
  }

  if (object.type === 'door' && object.side === 'east') {
    return {
      x: object.x + object.width + 0.35,
      y: object.y + object.height / 2,
    }
  }

  if (object.type === 'door' && object.side === 'west') {
    return {
      x: Math.max(0.35, object.x - 1.2),
      y: object.y + object.height / 2,
    }
  }

  return {
    x: object.x + object.width + 0.25,
    y: object.y + object.height + 0.32,
  }
}

export default App
