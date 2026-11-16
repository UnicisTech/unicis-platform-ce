import { getSession } from '@/lib/session';
import type { NextApiRequest, NextApiResponse } from 'next';
import { openai } from '@/lib/chatbot';
import { getAiAccess, getAiMembership } from '@/lib/ai/access';
import { FEATURE_TIER } from '@/lib/licensing/features';
import env from '@/lib/env';
import type { ChatCompletionMessageParam } from 'openai/resources/chat/completions';

const toText = (content: unknown) => {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) =>
        part && typeof part === 'object' && 'text' in part
          ? String((part as { text?: unknown }).text || '')
          : ''
      )
      .join('');
  }
  return '';
};

const toOpenAIMessage = (message: unknown): ChatCompletionMessageParam => {
  const role =
    message &&
    typeof message === 'object' &&
    'role' in message &&
    (message as { role?: unknown }).role === 'assistant'
      ? 'assistant'
      : message &&
          typeof message === 'object' &&
          'role' in message &&
          (message as { role?: unknown }).role === 'system'
        ? 'system'
        : 'user';

  const content =
    message && typeof message === 'object'
      ? toText((message as { content?: unknown }).content)
      : '';

  if (role === 'assistant') {
    return { role: 'assistant', content };
  }
  if (role === 'system') {
    return { role: 'system', content };
  }
  return { role: 'user', content };
};

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  const { method } = req;
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vary', 'Cookie');

  try {
    switch (method) {
      case 'POST':
        await handlePOST(req, res);
        break;
      default:
        res.setHeader('Allow', 'POST');
        res.status(405).json({
          error: { message: `Method ${method} Not Allowed` },
        });
    }
  } catch {
    res.status(503).json({ error: { message: 'errors.somethingWentWrong' } });
  }
}

const handlePOST = async (req: NextApiRequest, res: NextApiResponse) => {
  const session = await getSession(req, res);
  if (!session?.user?.id) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const slug = req.query.slug;
  if (typeof slug !== 'string' || !slug || slug.length > 256) {
    return res.status(400).json({ error: { message: 'Invalid team slug' } });
  }
  const member = await getAiMembership(session.user.id, slug);
  if (!member) {
    return res
      .status(403)
      .json({ error: { message: 'Insufficient team permissions' } });
  }

  const messages: ChatCompletionMessageParam[] = Array.isArray(req.body)
    ? req.body
        .map(toOpenAIMessage)
        .filter(
          (message) =>
            typeof message.content === 'string' &&
            message.content.trim().length > 0
        )
    : [];
  const model = env.ai.model;

  if (!model) {
    return res.status(500).json({
      error: { message: 'AI model is not configured. Please set AI_MODEL.' },
    });
  }

  if (messages.length === 0) {
    return res.status(400).json({
      error: { message: 'No valid messages provided.' },
    });
  }

  // Check committed, verified state immediately before starting new inference.
  const access = await getAiAccess(member.teamId, member.role);
  if (!access.canExecute) {
    return res.status(403).json({
      error: {
        code: 'LICENSE_REQUIRED',
        requiredTier: FEATURE_TIER.aiChat,
        message: 'ai-license-required',
      },
    });
  }
  const completion = await openai.chat.completions.create({
    max_tokens: 512,
    messages,
    model,
    temperature: 0,
  });

  const chatbotResponse = completion.choices[0].message;
  const response = {
    role: 'assistant',
    content: toText(chatbotResponse.content),
  };

  res.status(200).json({
    data: {
      response,
    },
  });
};
