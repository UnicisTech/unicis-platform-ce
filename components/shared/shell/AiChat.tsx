import {
  useState,
  useEffect,
  useRef,
  FormEvent,
  type ComponentProps,
} from 'react';
import ReactMarkdown from 'react-markdown';
import {
  XMarkIcon,
  PaperAirplaneIcon,
  ChatBubbleBottomCenterTextIcon,
} from '@heroicons/react/24/outline';
import toast from 'react-hot-toast';
import { useRouter } from 'next/router';
import { defaultHeaders } from '@/lib/common';
import type {
  ApiResponse,
  ChatbotResponse,
  ChatbotResponseReturned,
} from 'types';
import { useTranslation } from 'next-i18next';
import { Button } from '@/components/shadcn/ui/button';
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  CardFooter,
} from '@/components/shadcn/ui/card';
import { Input } from '@/components/shadcn/ui/input';
import useTeam from 'hooks/useTeam';
import useAiAccess from '@/hooks/useAiAccess';
import { UpgradeGate } from '@/components/shared/UpgradeGate';
import { FEATURE_TIER } from '@/lib/licensing/features';
import useCanAccess from '@/hooks/useCanAccess';

const TeamAiChat = ({ team }: { team: { id: string; slug: string } }) => {
  const [visible, setVisible] = useState(false);
  const [messages, setMessages] = useState<ChatbotResponse[]>([]);
  const [isTyping, setIsTyping] = useState(false);
  const [remarkPlugins, setRemarkPlugins] = useState<
    NonNullable<ComponentProps<typeof ReactMarkdown>['remarkPlugins']>
  >([]);
  const { t } = useTranslation('common');
  const { canExecute, isLoading, error, refresh } = useAiAccess(
    team.slug,
    team.id
  );
  const router = useRouter();
  const canReadBilling = useCanAccess(team.slug).canAccess('team_billing', [
    'read',
  ]);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const requestRef = useRef<AbortController | null>(null);

  const togglePopup = () => {
    setVisible((v) => !v);
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    if (!canExecute || isTyping || requestRef.current) {
      return;
    }
    const form = e.currentTarget;
    const input = form.elements.namedItem('prompt') as HTMLInputElement;
    const userText = input.value.trim();
    if (!userText) return;

    const newMessages: ChatbotResponse[] = [
      ...messages,
      { content: userText, role: 'user' },
    ];
    form.reset();
    setMessages(newMessages);
    setIsTyping(true);
    const controller = new AbortController();
    requestRef.current = controller;

    try {
      const params = new URLSearchParams({ slug: team.slug });
      const res = await fetch(`/api/chatbot?${params.toString()}`, {
        method: 'POST',
        headers: defaultHeaders,
        body: JSON.stringify(newMessages),
        signal: controller.signal,
      });
      const json = (await res.json()) as ApiResponse<ChatbotResponseReturned>;
      if (controller.signal.aborted) return;
      if (!res.ok) {
        if (res.status === 403) void refresh().catch(() => undefined);
        const message = json.error?.message || t('errors.somethingWentWrong');
        toast.error(t(message, message));
      } else {
        setMessages((prev) => [...prev, json.data.response]);
      }
    } catch {
      if (!controller.signal.aborted)
        toast.error(t('errors.somethingWentWrong'));
    } finally {
      if (!controller.signal.aborted) {
        requestRef.current = null;
        setIsTyping(false);
      }
    }
  };

  useEffect(() => () => requestRef.current?.abort(), []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    // `remark-gfm` relies on regex lookbehind in one of its parsing paths.
    // Older Safari versions do not support lookbehind and can crash on load,
    // so we only enable the plugin when the runtime supports it.
    const supportsLookbehind = (() => {
      try {
        new RegExp('(?<=x)y');
        return true;
      } catch {
        return false;
      }
    })();

    if (!supportsLookbehind) {
      return;
    }

    let mounted = true;

    void import('remark-gfm').then((mod) => {
      if (mounted) {
        setRemarkPlugins([mod.default]);
      }
    });

    return () => {
      mounted = false;
    };
  }, []);

  return (
    <>
      {/* Toggle Button — visible for all plans */}
      <div
        className={`fixed right-4 bottom-4 z-50 transition-all duration-300 transform ${
          visible
            ? 'opacity-0 translate-y-4 pointer-events-none'
            : 'opacity-100 translate-y-0'
        }`}
      >
        <Button
          onClick={togglePopup}
          variant="secondary"
          className="flex items-center gap-2"
        >
          <ChatBubbleBottomCenterTextIcon className="w-5 h-5" />
          {t('ai-chatbot')}
        </Button>
      </div>

      {/* Chat Popup */}
      <div
        aria-hidden={!visible}
        className={`fixed right-4 bottom-16 z-50 h-[80vh] transition-all duration-300 transform ${
          visible
            ? 'opacity-100 translate-x-0'
            : 'opacity-0 translate-x-full pointer-events-none'
        }`}
      >
        <Card className="relative w-[20rem] md:w-[32rem] h-full flex flex-col shadow-lg border">
          <button
            onClick={togglePopup}
            className="absolute top-2 right-2 text-gray-500 hover:text-gray-700"
            aria-label={t('close')}
          >
            <XMarkIcon className="w-5 h-5" />
          </button>

          <CardHeader className="p-4">
            <CardTitle>{t('ai-chatbot')}</CardTitle>
          </CardHeader>

          <CardContent className="grow overflow-auto px-4 pb-4">
            {isLoading ? (
              <p role="status">{t('loading')}</p>
            ) : error ? (
              <p role="status">{t('ai-access-unavailable')}</p>
            ) : !canExecute ? (
              <div className="mb-4">
                {messages.length > 0 && (
                  <p
                    role="status"
                    className="mb-3 text-sm text-muted-foreground"
                  >
                    {t('ai-license-read-only')}
                  </p>
                )}
                <UpgradeGate
                  featureName={t('ai-chatbot')}
                  description={t('upgrade-gate.grc-assistant-description')}
                  requiredPlan={FEATURE_TIER.aiChat}
                  onUpgrade={
                    canReadBilling
                      ? () => router.push(`/teams/${team.slug}/billing`)
                      : undefined
                  }
                />
              </div>
            ) : null}
            {messages.map((msg, i) => (
              <div
                key={i}
                className={`chat ${msg.role === 'assistant' ? 'chat-start' : 'chat-end'}`}
              >
                <div className="chat-image avatar">
                  <div className="w-10 rounded-full">
                    <img
                      src={
                        msg.role === 'assistant'
                          ? '/chatbot_assistant.png'
                          : '/chatbot_user.png'
                      }
                      alt=""
                    />
                  </div>
                </div>
                <div className="chat-bubble bg-muted text-muted-foreground">
                  <ReactMarkdown
                    remarkPlugins={remarkPlugins}
                    components={{
                      ol: ({ children }) => (
                        <ol className="list-decimal py-2 pl-6">{children}</ol>
                      ),
                      li: ({ children }) => (
                        <li className="mb-2">{children}</li>
                      ),
                    }}
                  >
                    {msg.content}
                  </ReactMarkdown>
                </div>
              </div>
            ))}
            <div ref={messagesEndRef} />
            {isTyping && (
              <p className="mt-2 text-sm italic text-gray-500 animate-pulse">
                {t('ai-is-typing')}
              </p>
            )}
          </CardContent>

          <CardFooter className="border-t p-4">
            <form onSubmit={handleSubmit} className="flex w-full gap-2">
              <Input
                name="prompt"
                aria-label={t('ai-type-a-question')}
                disabled={!canExecute || isTyping}
                placeholder={t('ai-type-a-question')}
                className="flex-1"
              />
              <Button
                type="submit"
                variant="ghost"
                className="p-2"
                aria-label={t('ai-send')}
                disabled={!canExecute || isTyping}
              >
                <PaperAirplaneIcon className="w-5 h-5" />
              </Button>
            </form>
          </CardFooter>
        </Card>
      </div>
    </>
  );
};

const AiChat = () => {
  const { team, isLoading } = useTeam();
  if (isLoading || !team) return null;
  // Histories and in-flight responses must never cross team boundaries.
  return <TeamAiChat key={team.id} team={team} />;
};

export default AiChat;
