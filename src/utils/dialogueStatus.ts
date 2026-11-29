export type DialogueStatus =
  | 'doing'
  | 'screening'
  | 'screening_failed'
  | 'ai_screening_failed'
  | 'pending_submit'
  | 'pending_clean'
  | 'pending_review'
  | 'review_failed'
  | 'pending_final'
  | 'final_passed'
  | 'final_failed';

export type DialogueTab = 'all' | 'todo' | 'auditing' | 'done';

export const DIALOGUE_STATUS_META: Record<
  DialogueStatus,
  { label: string; tone: 'blue' | 'red' | 'orange' | 'green' | 'gray' }
> = {
  doing: { label: '进行中', tone: 'blue' },
  screening: { label: '初筛中', tone: 'blue' },
  screening_failed: { label: '初筛未通过', tone: 'red' },
  ai_screening_failed: { label: 'AI初筛失败', tone: 'red' },
  pending_submit: { label: '待提交', tone: 'orange' },
  pending_clean: { label: '待清洗', tone: 'gray' },
  pending_review: { label: '待初审', tone: 'gray' },
  review_failed: { label: '初审未通过', tone: 'red' },
  pending_final: { label: '待终审', tone: 'gray' },
  final_passed: { label: '终审通过', tone: 'green' },
  final_failed: { label: '终审未通过', tone: 'red' },
};

export const TAB_STATUSES: Record<Exclude<DialogueTab, 'all'>, DialogueStatus[]> = {
  todo: ['doing', 'pending_submit', 'ai_screening_failed'],
  auditing: ['screening', 'pending_clean', 'pending_review', 'pending_final'],
  done: ['screening_failed', 'review_failed', 'final_passed', 'final_failed'],
};

const RECORD_STATUS_MAP: Record<string, DialogueStatus> = {
  IN_PROGRESS: 'doing',
  AI_SCREENING: 'screening',
  AI_REJECTED: 'screening_failed',
  AI_FAILED: 'ai_screening_failed',
  PENDING_SUBMIT: 'pending_submit',
  ENDED: 'pending_submit',
  SUBMITTED: 'pending_clean',
  CLEAN_PENDING: 'pending_clean',
  REVIEW_PENDING: 'pending_review',
  REVIEW_REJECTED: 'review_failed',
  FINAL_PENDING: 'pending_final',
  FINAL_APPROVED: 'final_passed',
  FINAL_REJECTED: 'final_failed',
};

export function toDialogueStatus(raw?: string): DialogueStatus {
  if (raw && raw in RECORD_STATUS_MAP) return RECORD_STATUS_MAP[raw];
  return 'doing';
}

export const REASON_TITLE: Partial<Record<DialogueStatus, string>> = {
  screening_failed: '未通过原因',
  ai_screening_failed: 'AI 初筛异常',
  review_failed: '初审未通过原因',
  final_failed: '终审未通过原因',
};

