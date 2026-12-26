// Ask the ERP (the website's #/ask, administrator and CFO): questions about sales, menu items, approvals and supplier
// balances, answered by Claude from the figures in the system. Claude can only read.
import { useQuery } from '@tanstack/react-query';
import { AskChat } from '@/components/AskChat';
import { ASK_EXAMPLES, askErp } from '@/lib/ai-core';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';

export default function AskErp() {
  const { t } = useSession();
  const av = useQuery({ queryKey: ['ai', 'available'], queryFn: () => api<{ assistant?: boolean }>('GET', '/api/ai/available') });
  return (
    <AskChat title={t('Ask the ERP')} sub={t('Ask about sales, menu items, approvals and supplier balances. Answers come from the figures in the system.')} icon="chatbubbles-outline"
      kept={askErp} examples={ASK_EXAMPLES.map((x) => t(x))} on={!!av.data?.assistant} off={av.data ? t('AI is not switched on yet. The administrator sets it up under AI Settings.') : null}
      foot={t('Claude can only read; it cannot change, approve or send anything. Check a figure on its own screen before acting on it.')}
      send={async (question, history) => ({ text: (await api<{ answer: string }>('POST', '/api/ai/ask', { question, history })).answer })} />
  );
}
