import { useState } from 'react'
import type { ReactNode } from 'react'
import {
  ArrowDown,
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronDown,
  Copy,
  Globe2,
  KeyRound,
  Laptop,
  Monitor,
  ShieldCheck,
  Smartphone,
  Terminal,
  Wifi,
} from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@hrms/ui'
import { Button } from '#/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '#/components/ui/tabs'
import { ResetPasswordButton, useWifiPasswordReset } from './wifi-password-reset'

const CAT_URL = 'https://cat.eduroam.org/'
const DEVICES = [
  {
    id: 'android',
    label: 'Android',
    icon: Smartphone,
    method: 'Connect with getEduroam',
    source: 'Google Play Store',
    kind: 'app',
  },
  {
    id: 'ios',
    label: 'iPhone / iPad',
    icon: Smartphone,
    method: 'Connect with getEduroam',
    source: 'App Store',
    kind: 'app',
  },
  { id: 'windows', label: 'Windows', icon: Monitor, method: 'Install your UCC configuration', kind: 'profile' },
  { id: 'macos', label: 'macOS', icon: Laptop, method: 'Install your UCC profile', kind: 'profile' },
  { id: 'linux', label: 'Linux', icon: Terminal, method: 'Set up with the CAT installer', kind: 'profile' },
  { id: 'chromebook', label: 'Chromebook', icon: Laptop, method: 'Set up with the CAT profile', kind: 'profile' },
] as const

type Device = (typeof DEVICES)[number]
type Audience = 'Staff' | 'Student'

function ExternalLink({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        'inline-flex max-w-full items-center gap-1.5 rounded-md border px-2 py-1 align-baseline font-semibold leading-snug transition-colors hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary',
        KEYWORD_TONES.network,
        className,
      )}
    >
      {children}
      <ArrowUpRight aria-hidden="true" className="size-3.5 shrink-0" />
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  )
}

const KEYWORD_TONES = {
  network: 'border-sky-200 bg-sky-50 text-sky-800',
  app: 'border-primary/15 bg-primary-soft text-primary',
  account: 'border-pink-200 bg-pink-50 text-pink-800',
  setting: 'border-amber-200 bg-amber-50 text-amber-900',
} as const

function Keyword({ children, tone = 'network' }: { children: ReactNode; tone?: keyof typeof KEYWORD_TONES }) {
  return (
    <span
      className={cn(
        'inline-block max-w-full rounded-md border px-2 py-0.5 align-baseline text-[0.85em] leading-snug font-semibold break-words',
        KEYWORD_TONES[tone],
      )}
    >
      {children}
    </span>
  )
}

function Steps({ steps }: { steps: Array<{ title: string; body: ReactNode }> }) {
  return (
    <ol className="divide-y divide-slate-100">
      {steps.map((step, i) => (
        <li
          key={step.title}
          style={{ animationDelay: `${i * 45}ms` }}
          className="portal-enter flex gap-4 py-5 first:pt-0 last:pb-0 sm:gap-5"
        >
          <span
            aria-hidden="true"
            className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft font-mono text-base font-semibold text-primary"
          >
            {String(i + 1).padStart(2, '0')}
          </span>
          <div className="min-w-0">
            <h4 className="text-sm font-bold text-slate-900">{step.title}</h4>
            <div className="mt-1.5 text-sm leading-7 text-slate-600">{step.body}</div>
          </div>
        </li>
      ))}
    </ol>
  )
}

function DeviceGuide({ device, audience }: { device: Device; audience: Audience }) {
  const profile = `Eduroam / UCC WIFI - ${audience}`
  const steps: Array<{ title: string; body: ReactNode }> = [
    device.kind === 'app'
      ? {
          title: 'Get the app',
          body: (
            <>
              Open the <Keyword tone="app">{device.source}</Keyword>, search for{' '}
              <Keyword tone="app">getEduroam</Keyword>, and install it. Launch the app to begin.
            </>
          ),
        }
      : {
          title: 'Get the UCC installer',
          body: (
            <>
              Open <ExternalLink href={CAT_URL}>eduroam CAT</ExternalLink> and choose{' '}
              <Keyword tone="setting">Download your eduroam installer</Keyword>.
            </>
          ),
        },
    {
      title: 'Choose your institution and profile',
      body: (
        <>
          Select <Keyword tone="account">University of Cape Coast</Keyword>, then choose{' '}
          <Keyword tone="account">{profile}</Keyword>.
        </>
      ),
    },
  ]
  switch (device.id) {
    case 'android':
      steps.push(
        {
          title: 'Sign in to the network',
          body: (
            <>
              Enter your full institutional email and wireless password. Accept the certificate supplied through the app
              if prompted.
            </>
          ),
        },
        {
          title: 'You’re ready to connect',
          body: (
            <>
              Open Wi-Fi settings and confirm that <Keyword>Eduroam / UCC WIFI</Keyword> is connected.
            </>
          ),
        },
      )
      break
    case 'ios':
      steps.push(
        {
          title: 'Sign in and download your profile',
          body: (
            <>Enter your institutional email and wireless password, then allow the configuration profile to download.</>
          ),
        },
        {
          title: 'Install the configuration',
          body: (
            <>
              Open <Keyword tone="setting">Settings → General → VPN &amp; Device Management</Keyword>. Select the
              downloaded profile, install it, and trust its certificates when prompted.
            </>
          ),
        },
        {
          title: 'Connect to campus Wi-Fi',
          body: (
            <>
              Open Wi-Fi settings and connect to <Keyword>Eduroam / UCC WIFI</Keyword>.
            </>
          ),
        },
      )
      break
    case 'windows':
      steps.push(
        {
          title: 'Download and run the installer',
          body: (
            <>
              Choose the Windows installer for University of Cape Coast. Open the downloaded file and enter your
              institutional email and wireless password.
            </>
          ),
        },
        {
          title: 'Finish and connect',
          body: (
            <>
              Select <Keyword tone="setting">Install</Keyword>, then <Keyword tone="setting">Finish</Keyword>. Connect
              to <Keyword>Eduroam / UCC WIFI</Keyword> from your Wi-Fi menu.
            </>
          ),
        },
      )
      break
    case 'macos':
      steps.push(
        { title: 'Download the macOS profile', body: <>Select the macOS download and open the downloaded file.</> },
        {
          title: 'Install in System Settings',
          body: (
            <>
              Open <Keyword tone="setting">System Settings</Keyword> and search for{' '}
              <Keyword tone="setting">Profiles</Keyword>. Open the eduroam profile and follow the installation prompts.
            </>
          ),
        },
        {
          title: 'Sign in and connect',
          body: (
            <>
              Enter your institutional email and wireless password; repeat if prompted. Trust the certificates supplied
              with the profile and connect to <Keyword>Eduroam / UCC WIFI</Keyword>.
            </>
          ),
        },
      )
      break
    case 'linux':
      steps.push(
        {
          title: 'Download your Linux installer',
          body: <>Choose the Linux download for the UCC profile. Save the installer to your device.</>,
        },
        {
          title: 'Run the downloaded installer',
          body: (
            <>
              Open a terminal in the download folder. Follow the command and prerequisites shown on the CAT download
              page for your installer.
            </>
          ),
        },
        {
          title: 'Sign in and connect',
          body: (
            <>
              Enter your institutional email and wireless password when prompted, then connect to{' '}
              <Keyword>Eduroam / UCC WIFI</Keyword>.
            </>
          ),
        },
      )
      break
    case 'chromebook':
      steps.push(
        {
          title: 'Download the Chromebook profile',
          body: <>Choose the Chromebook download and follow the profile installation instructions provided by CAT.</>,
        },
        {
          title: 'Connect to the network',
          body: (
            <>
              Turn on Wi-Fi and select <Keyword>Eduroam / UCC WIFI</Keyword>. Enter your institutional email and
              wireless password to connect.
            </>
          ),
        },
      )
      break
  }
  return (
    <>
      <div className="mb-7 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="eyebrow mb-2">{device.label} setup</p>
          <h3 className="text-xl font-bold tracking-tight text-primary">
            {device.kind === 'app' ? (
              <>
                Connect with <Keyword tone="app">getEduroam</Keyword>
              </>
            ) : (
              device.method
            )}
          </h3>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-pink-50 px-2.5 py-1 text-[11px] font-semibold text-pink-800">
          <ShieldCheck className="size-3.5" aria-hidden="true" /> Recommended
        </span>
      </div>
      <Steps steps={steps} />
      {device.id === 'macos' && (
        <p className="mt-6 rounded-xl bg-slate-50 px-4 py-3 text-xs leading-6 text-slate-600">
          <strong>Using macOS Monterey or earlier?</strong> You may need a network adapter to get online while
          configuring the profile.
        </p>
      )}
      {['android', 'windows', 'linux', 'chromebook'].includes(device.id) && (
        <details className="group mt-8 border-t border-dashed pt-5">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold text-slate-700 [&::-webkit-details-marker]:hidden">
            Prefer manual setup?
            <ChevronDown aria-hidden="true" className="size-4 transition-transform group-open:rotate-180" />
          </summary>
          <div className="pt-5">
            <p className="mb-4 text-sm leading-6 text-slate-600">
              Open your device’s Wi-Fi settings, select <Keyword>Eduroam / UCC WIFI</Keyword>, and enter your full
              institutional email and wireless password.
            </p>
            {device.id === 'android' ? (
              <ManualSettings />
            ) : (
              <p className="text-sm leading-6 text-slate-600">
                Complete the network’s certificate prompt to connect. If your device asks for additional authentication
                or certificate settings, use the UCC installer above or contact support.
              </p>
            )}
          </div>
        </details>
      )}
    </>
  )
}

function ManualSettings() {
  const settings = [
    ['Security', 'WPA2-Enterprise'],
    ['EAP method', 'TTLS'],
    ['Phase 2 authentication', 'PAP'],
    ['Identity', 'Your full institutional email'],
    ['Password', 'Your wireless password'],
    ['Anonymous identity', 'Leave blank'],
    ['CA certificate', 'Do not validate (where applicable)'],
  ]
  async function copySettings() {
    try {
      await navigator.clipboard.writeText(settings.map(([key, value]) => `${key}: ${value}`).join('\n'))
      toast.success('Network settings copied')
    } catch {
      toast.error('Could not copy. Select the settings below to copy them manually.')
    }
  }
  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h4 className="text-sm font-bold text-primary">Network settings</h4>
        <Button variant="ghost" size="sm" onClick={() => void copySettings()}>
          <Copy /> Copy settings
        </Button>
      </div>
      <dl className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white px-4">
        {settings.map(([key, value]) => (
          <div key={key} className="grid gap-1 py-3 text-xs sm:grid-cols-2 sm:gap-4">
            <dt className="text-slate-500">{key}</dt>
            <dd className="leading-6">
              <Keyword tone={key === 'Identity' || key === 'Password' ? 'account' : 'setting'}>{value}</Keyword>
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs leading-6 text-slate-500">
        “Do not validate” skips server certificate verification. Prefer the <Keyword tone="app">getEduroam</Keyword> app
        or <ExternalLink href={CAT_URL}>eduroam CAT</ExternalLink> profile to configure certificates securely.
      </p>
    </div>
  )
}

const QUESTIONS = [
  {
    question: 'Which email address should I use?',
    answer: (
      <>
        Use your full institutional address: <Keyword tone="account">username@ucc.edu.gh</Keyword> for staff or{' '}
        <Keyword tone="account">username@stu.ucc.edu.gh</Keyword> for students. Match it to the Staff or Student profile
        when installing.
      </>
    ),
  },
  {
    question: 'Does resetting my wireless password change my email password?',
    answer: (
      <>
        No. The self-service reset on this page is for wireless network authentication only. It does not reset your
        institutional email password.
      </>
    ),
  },
  {
    question: 'My device keeps trying an old password. What should I do?',
    answer: (
      <>
        Forget the saved Eduroam / UCC WIFI or UCC WIFI network in your device’s Wi-Fi settings, then follow the setup
        guide again with your current wireless password.
      </>
    ),
  },
  {
    question: 'I cannot find my institution or install the profile.',
    answer: (
      <>
        Check that you are using <Keyword tone="app">getEduroam</Keyword> or the{' '}
        <ExternalLink href={CAT_URL}>eduroam CAT</ExternalLink> website, then search for University of Cape Coast. If
        the installation fails, check that the download matches your device and that you selected the correct Staff or
        Student profile before trying again.
      </>
    ),
  },
]

export function WifiKnowledgeBase({ institutionalEmail }: { institutionalEmail?: string | null }) {
  const reset = useWifiPasswordReset(institutionalEmail)
  const [audience, setAudience] = useState<Audience>('Staff')
  const [network, setNetwork] = useState('eduroam')
  const [device, setDevice] = useState('android')
  return (
    <div className="portal-motion mx-auto max-w-6xl pb-6">
      {reset.dialog}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-xs text-slate-500">
          <BookOpen className="size-3.5" aria-hidden="true" /> Tools &amp; Support <span aria-hidden="true">/</span>
          <span className="font-semibold text-primary">Knowledge base</span>
        </p>
      </div>
      <header className="portal-enter relative isolate overflow-hidden rounded-3xl border border-slate-200 bg-white px-6 py-9 sm:px-9 sm:py-11">
        <div
          aria-hidden="true"
          className="portal-halo pointer-events-none absolute -top-16 -right-20 size-80 rounded-full border border-primary/5 bg-slate-50 sm:-right-8"
        >
          <div className="absolute inset-9 rounded-full border border-primary/5" />
          <div className="absolute inset-18 rounded-full border border-primary/5" />
        </div>
        <div className="relative max-w-xl">
          <p className="mb-4 flex items-center gap-2 font-mono text-[10px] font-medium tracking-[0.18em] text-slate-500 uppercase">
            <span className="size-1.5 rounded-full bg-pink-500" /> University of Cape Coast
          </p>
          <h1 className="text-3xl leading-tight font-extrabold tracking-tight text-primary sm:text-4xl">
            Eduroam &amp; Wi-Fi<span className="mt-1 block font-medium text-slate-400">Your campus, connected.</span>
          </h1>
          <p className="mt-5 max-w-md text-sm leading-7 text-slate-600">
            A straightforward guide to getting online. Choose your network and device, then follow the steps to connect.
          </p>
          <a
            href="#wifi-setup"
            className="portal-lift mt-6 inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
          >
            Find your setup guide <ArrowDown className="size-3.5" aria-hidden="true" />
          </a>
        </div>
        <div
          aria-hidden="true"
          className="absolute top-1/2 right-12 hidden -translate-y-1/2 flex-col items-center gap-4 xl:flex"
        >
          <span className="portal-enter flex size-24 items-center justify-center rounded-3xl border border-white bg-white/90 text-primary shadow-[0_12px_40px_-16px_rgba(23,37,84,0.25)]">
            <Wifi className="size-10 stroke-[1.5]" />
          </span>
          <span className="font-mono text-[10px] tracking-[0.2em] text-slate-400 uppercase">Campus wireless</span>
        </div>
      </header>

      <div className="mt-9 grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_240px] xl:gap-12">
        <div className="min-w-0 space-y-10">
          <section
            id="wifi-before"
            className="portal-enter scroll-mt-6"
            style={{ animationDelay: '70ms' }}
            aria-labelledby="wifi-before-title"
          >
            <SectionTitle
              number="01"
              id="wifi-before-title"
              title="Before you begin"
              subtitle="A few things to have ready."
            />
            <div className="space-y-4">
              {[
                <>
                  Have your institutional email and <Keyword tone="account">wireless password</Keyword> ready. Use an
                  existing internet connection to download the app or profile.
                </>,
                <>
                  If you have connected before, forget the saved <Keyword tone="network">Eduroam / UCC WIFI</Keyword> or{' '}
                  <Keyword tone="network">UCC WIFI</Keyword> network on your device.
                </>,
                <>
                  Need a fresh password?{' '}
                  <ResetPasswordButton onClick={reset.request} disabled={reset.pending}>
                    Reset your wireless password
                  </ResetPasswordButton>
                  . This is for Wi-Fi access only, not your institutional email.
                </>,
              ].map((item, index) => (
                <div key={index} className="flex gap-3 text-sm leading-7 text-slate-600">
                  <Check aria-hidden="true" className="mt-1.5 size-4 shrink-0 text-primary" />
                  <p>{item}</p>
                </div>
              ))}
            </div>
            <fieldset className="mt-6 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
              <legend className="sr-only">Your account type</legend>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-bold text-slate-800">I’m connecting as</p>
                  <p className="mt-1 text-xs text-slate-500">Your account determines your setup profile.</p>
                </div>
                <div className="flex rounded-full bg-slate-100 p-1">
                  {(['Staff', 'Student'] as const).map((value) => (
                    <label key={value} className="cursor-pointer">
                      <input
                        type="radio"
                        name="wifi-audience"
                        value={value}
                        checked={audience === value}
                        onChange={() => setAudience(value)}
                        className="peer sr-only"
                      />
                      <span className="block rounded-full px-4 py-1.5 text-xs font-semibold text-slate-500 transition peer-checked:bg-white peer-checked:text-primary peer-checked:shadow-sm peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary">
                        {value}
                      </span>
                    </label>
                  ))}
                </div>
              </div>
              <div aria-live="polite" className="mt-4 grid gap-3 border-t border-slate-100 pt-4 text-xs sm:grid-cols-2">
                <div>
                  <p className="mb-1.5 text-slate-500">Email format</p>
                  <Keyword tone="account">
                    {audience === 'Staff' ? 'username@ucc.edu.gh' : 'username@stu.ucc.edu.gh'}
                  </Keyword>
                </div>
                <div>
                  <p className="mb-1.5 text-slate-500">Profile to select</p>
                  <Keyword tone="account">Eduroam / UCC WIFI - {audience}</Keyword>
                </div>
              </div>
            </fieldset>
          </section>

          <section
            id="wifi-setup"
            className="portal-enter scroll-mt-6"
            style={{ animationDelay: '120ms' }}
            aria-labelledby="wifi-setup-title"
          >
            <SectionTitle
              number="02"
              id="wifi-setup-title"
              title="Choose your connection"
              subtitle="Use the guide for the network you see on your device."
            />
            <Tabs value={network} onValueChange={setNetwork}>
              <TabsList aria-label="Wireless network" className="mb-6 gap-4">
                <TabsTrigger value="eduroam" className="px-0 font-semibold">
                  <Globe2 /> Eduroam / UCC WIFI
                </TabsTrigger>
                <TabsTrigger value="uccwifi" className="px-0 font-semibold">
                  <Wifi /> UCC WIFI
                </TabsTrigger>
              </TabsList>
              <TabsContent value="eduroam" className="outline-none">
                <Tabs value={device} onValueChange={setDevice}>
                  <TabsList
                    aria-label="Your device"
                    className="grid grid-cols-3 gap-2 overflow-visible border-0 p-1 sm:grid-cols-6"
                  >
                    {DEVICES.map(({ id, label, icon: Icon }) => (
                      <TabsTrigger
                        key={id}
                        value={id}
                        className="portal-choice m-0 flex-col gap-2 rounded-xl border border-slate-200 bg-white px-1 py-3 text-[11px] whitespace-normal hover:border-primary/30 data-[state=active]:border-primary data-[state=active]:bg-primary-soft data-[state=active]:font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                      >
                        <Icon className="size-5!" aria-hidden="true" />
                        {label}
                      </TabsTrigger>
                    ))}
                  </TabsList>
                  {DEVICES.map((item) => (
                    <TabsContent
                      key={item.id}
                      value={item.id}
                      className="mt-5 rounded-2xl border border-slate-200 bg-white p-5 outline-none sm:p-7"
                    >
                      <DeviceGuide device={item} audience={audience} />
                    </TabsContent>
                  ))}
                </Tabs>
              </TabsContent>
              <TabsContent
                value="uccwifi"
                className="rounded-2xl border border-slate-200 bg-white p-5 outline-none sm:p-7"
              >
                <p className="eyebrow mb-2">Direct network setup</p>
                <h3 className="mb-7 text-xl font-bold tracking-tight text-primary">Connect to UCC WIFI</h3>
                <Steps
                  steps={[
                    {
                      title: 'Open your Wi-Fi settings',
                      body: (
                        <>
                          Go to <Keyword tone="setting">Settings → Network &amp; Internet → Wi-Fi</Keyword>, or your
                          device’s equivalent Wi-Fi menu. Turn on Wi-Fi.
                        </>
                      ),
                    },
                    {
                      title: 'Select the campus network',
                      body: (
                        <>
                          Choose <Keyword>UCC WIFI</Keyword> from the available networks.
                        </>
                      ),
                    },
                    {
                      title: 'Enter your network settings',
                      body: (
                        <>
                          Use the settings below with your full institutional email and wireless password. Leave
                          anonymous identity blank.
                        </>
                      ),
                    },
                  ]}
                />
                <div className="my-6">
                  <ManualSettings />
                </div>
                <p className="text-sm leading-7 text-slate-600">
                  Complete the certificate prompt if shown, then select <Keyword tone="setting">Connect</Keyword>.
                  Confirm your device shows a connected Wi-Fi status.
                </p>
              </TabsContent>
            </Tabs>
          </section>

          <section
            id="wifi-questions"
            className="portal-enter scroll-mt-6"
            style={{ animationDelay: '170ms' }}
            aria-labelledby="wifi-questions-title"
          >
            <SectionTitle
              number="03"
              id="wifi-questions-title"
              title="A little troubleshooting"
              subtitle="Answers to the common stumbling blocks."
            />
            <div className="divide-y divide-slate-200 border-y border-slate-200">
              {QUESTIONS.map(({ question, answer }) => (
                <details key={question} className="group">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-5 text-sm font-semibold text-slate-800 [&::-webkit-details-marker]:hidden">
                    {question}
                    <ChevronDown
                      aria-hidden="true"
                      className="size-4 shrink-0 text-slate-400 transition-transform group-open:rotate-180"
                    />
                  </summary>
                  <p className="pb-5 text-sm leading-7 text-slate-600">{answer}</p>
                </details>
              ))}
            </div>
          </section>
        </div>
        <aside className="portal-enter hidden space-y-7 lg:sticky lg:top-6 lg:block">
          <nav aria-label="On this page">
            <p className="eyebrow mb-4">In this guide</p>
            <ol className="space-y-1 border-l border-slate-200">
              {[
                ['wifi-before', 'Before you begin'],
                ['wifi-setup', 'Device setup'],
                ['wifi-questions', 'Troubleshooting'],
              ].map(([id, label], index) => (
                <li key={id}>
                  <a
                    href={`#${id}`}
                    className="-ml-px flex gap-3 border-l-2 border-transparent py-2 pl-4 text-xs text-slate-500 transition hover:border-primary hover:text-primary"
                  >
                    <span className="font-mono text-sm font-semibold text-slate-500">0{index + 1}</span>
                    {label}
                  </a>
                </li>
              ))}
            </ol>
          </nav>
          <div className="border-t border-slate-200 pt-6">
            <p className="eyebrow mb-4">Useful links</p>
            <div className="space-y-4 text-xs">
              <ResetPasswordButton onClick={reset.request} disabled={reset.pending}>
                <KeyRound aria-hidden="true" className="mr-1 size-3.5 shrink-0" /> Reset your wireless password
              </ResetPasswordButton>
              <ExternalLink href={CAT_URL}>
                <Globe2 aria-hidden="true" className="mr-1 size-3.5" /> eduroam CAT downloads
              </ExternalLink>
            </div>
          </div>
          <div className="rounded-xl bg-primary-soft/70 p-4">
            <ShieldCheck aria-hidden="true" className="mb-3 size-5 text-primary" />
            <p className="text-xs font-bold text-primary">Let the profile do the work.</p>
            <p className="mt-2 text-xs leading-6 text-slate-600">
              <Keyword tone="app">getEduroam</Keyword> and the <ExternalLink href={CAT_URL}>eduroam CAT</ExternalLink>{' '}
              profile configure your device securely and help prevent common setup mistakes.
            </p>
          </div>
        </aside>
      </div>
      <footer className="mt-10 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-slate-200 pt-4 text-[10px] text-slate-400">
        <Wifi className="size-3.5" aria-hidden="true" />
        <span>UCC connectivity guide</span>
        <span aria-hidden="true">·</span>
        <span>Eduroam &amp; campus wireless</span>
      </footer>
    </div>
  )
}

function SectionTitle({
  number,
  id,
  title,
  subtitle,
}: {
  number: string
  id: string
  title: string
  subtitle: string
}) {
  return (
    <div className="mb-6">
      <div className="mb-2 flex items-center gap-3">
        <span className="font-mono text-base font-semibold text-slate-500">{number}</span>
        <h2 id={id} className="text-lg font-bold tracking-tight text-primary">
          {title}
        </h2>
      </div>
      <p className="pl-9 text-xs leading-6 text-slate-500">{subtitle}</p>
    </div>
  )
}
