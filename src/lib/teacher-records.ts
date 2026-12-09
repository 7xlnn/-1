import type { SubmissionListItem, SubmissionType } from '@/services/homework'

export const EXERCISE_TYPES: SubmissionType[] = ['fragment', 'conceptualization', 'session']
export const TYPE_LABEL: Record<SubmissionType, string> = {
  fragment: '片段练习', conceptualization: '概念化', session: '完整咨询', mood: '情绪周记',
}

export interface StudentWork {
  key: string
  name: string
  no: string
  items: SubmissionListItem[]
}

// 学号或设备标识是分组依据，同名学生不会合并。旧数据缺少标识时单独保留。
export function groupStudentWork(items: SubmissionListItem[]): StudentWork[] {
  const groups = new Map<string, StudentWork>()
  for (const item of items) {
    const no = item.student_id || item.student_no || ''
    const key = no || `submission-${item.id}`
    let student = groups.get(key)
    if (!student) {
      student = { key, name: item.student_name || '未填写姓名', no, items: [] }
      groups.set(key, student)
    }
    student.items.push(item)
  }
  return [...groups.values()]
}

export function scoredWork(items: SubmissionListItem[]) {
  return items.filter(item => item.type !== 'mood' && item.status === 'graded' &&
    typeof item.score === 'number' && Number.isFinite(item.score))
}

export function averageScore(items: SubmissionListItem[]): string {
  const scored = scoredWork(items)
  if (!scored.length) return '—'
  return (scored.reduce((sum, item) => sum + (item.score as number), 0) / scored.length).toFixed(1)
}

export function studentLabel(no: string) {
  return !no ? '缺少学生标识' : no.startsWith('stu_') ? '未填写学号（按设备区分）' : `学号 ${no}`
}

// 防止学生填写的文本被 Excel 当作公式执行，同时保留逗号、引号和换行。
function csvCell(value: unknown) {
  const text = String(value ?? '')
  return `"${(/^[=+@\-\t\r\n]/.test(text) ? "'" : '') + text.replace(/"/g, '""')}"`
}

export function gradebookCsv(students: StudentWork[]): string {
  const rows: unknown[][] = [['姓名', '学生标识/学号', '片段练习均分', '概念化均分', '完整咨询均分', '已评分份数', '已提交作业份数（不含周记）', '教师均分']]
  for (const student of students) {
    rows.push([student.name, student.no,
      ...EXERCISE_TYPES.map(type => averageScore(student.items.filter(item => item.type === type))),
      scoredWork(student.items).length, student.items.filter(item => item.type !== 'mood').length, averageScore(student.items)])
  }
  rows.push([], ['作业明细'], ['姓名', '学生标识/学号', '作业编号', '练习类型', '作业名称', '提交时间', '状态', '教师评分', '教师评语'])
  for (const student of students) {
    for (const item of student.items) {
      rows.push([student.name, student.no, item.id, TYPE_LABEL[item.type], item.title, item.created_at,
        item.status === 'pending' ? '待处理' : item.status === 'graded' ? '已批改' : '已查看',
        scoredWork([item]).length ? item.score : '', item.comment || ''])
    }
  }
  return '\uFEFF' + rows.map(row => row.map(csvCell).join(',')).join('\r\n')
}
