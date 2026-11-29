export type HcpCardStatus = 'doing' | 'finished' | 'invalid' | 'halted';

export type HcpCardTask = {
  inviteStatus?: string;
  channelStatus?: string;
  projectStatus?: string;
};

/** 元医采集卡片：进行中 / 已完成 / 已停止 / 已失效；接口停了或完成了则不能再对话。 */
export function resolveHcpCardStatus(task: HcpCardTask): HcpCardStatus {
  if (task.inviteStatus === 'COMPLETED') return 'finished';
  if (task.inviteStatus === 'REVOKED') return 'invalid';
  if (task.channelStatus === 'DELETED') return 'invalid';
  if (task.projectStatus === 'VOIDED') return 'halted';
  if (task.channelStatus === 'COLLECTING') return 'doing';
  return 'halted';
}

export function hcpCardMeta(task: HcpCardTask) {
  const status = resolveHcpCardStatus(task);
  if (status === 'doing') return { status, label: '进行中', tone: 'doing' as const };
  if (status === 'finished') return { status, label: '已完成', tone: 'finished' as const };
  if (status === 'invalid') return { status, label: '已失效', tone: 'invalid' as const };
  if (task.channelStatus === 'COMPLETED') return { status, label: '已完成', tone: 'finished' as const };
  return { status, label: '已停止', tone: 'removed' as const };
}

export function hcpCannotStartMessage(task: HcpCardTask): string {
  return `当前接口${hcpCardMeta(task).label}，不可新建对话`;
}

