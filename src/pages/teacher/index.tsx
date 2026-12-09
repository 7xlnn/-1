import { useState, useCallback, useMemo } from 'react'
import Taro, { useDidShow } from '@tarojs/taro'
import { View, Text } from '@tarojs/components'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { Accordion, AccordionItem, AccordionTrigger, AccordionContent } from '@/components/ui/accordion'
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select'
import { Progress } from '@/components/ui/progress'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { fetchTeacherList, deleteSubmission, fetchTeacherStats, SubmissionListItem, SubmissionType, TeacherStats } from '@/services/homework'
import { averageScore, scoredWork, groupStudentWork, studentLabel, gradebookCsv, EXERCISE_TYPES, TYPE_LABEL } from '@/lib/teacher-records'
import { useIdentity } from '@/store/identity'
import { ClipboardCheck, LogOut, Trash2, Users, FileCheck, Hourglass, Star, ChartColumn, ChartBarBig } from 'lucide-react-taro'

function formatTime(iso: string) {
  if (!iso) return ''
  const d = new Date(iso)
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

export default function TeacherPage() {
  const { role, setRole } = useIdentity()
  const [all, setAll] = useState<SubmissionListItem[]>([])
  const [stats, setStats] = useState<TeacherStats | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [tab, setTab] = useState('work')
  const [status, setStatus] = useState('pending')
  const [keyword, setKeyword] = useState('')
  const [gradeKeyword, setGradeKeyword] = useState('')
  const [typeFilter, setTypeFilter] = useState<SubmissionType | 'all'>('all')
  const [caseFilter, setCaseFilter] = useState('all')
  const [expanded, setExpanded] = useState<string | string[]>('')
  const [gradeExpanded, setGradeExpanded] = useState<string | string[]>('')
  const [visible, setVisible] = useState(20)
  const [gradeVisible, setGradeVisible] = useState(20)
  const [workLimit, setWorkLimit] = useState(10)

  const load = useCallback(async () => {
    setLoading(true)
    setError(false)
    try {
      setAll(await fetchTeacherList())
      // 统计失败不影响作业列表，成绩册直接使用全部作业计算。
      try { setStats(await fetchTeacherStats()) } catch { setStats(null) }
    } catch {
      setError(true)
      Taro.showToast({ title: '作业加载失败，请重试', icon: 'none' })
    } finally { setLoading(false) }
  }, [])

  useDidShow(() => {
    if (role !== 'teacher') { Taro.redirectTo({ url: '/pages/identity/index' }); return }
    load()
  })

  const students = useMemo(() => groupStudentWork(all), [all])
  const pendingCount = all.filter(item => item.status === 'pending').length
  const pendingStudents = students.filter(student => student.items.some(item => item.status === 'pending')).length
  const cases = [...new Set(all.filter(item => typeFilter === 'all' || item.type === typeFilter)
    .map(item => item.group?.trim()).filter((value): value is string => Boolean(value)))].sort()
  const query = keyword.trim().toLowerCase()
  const matchesStatus = (item: SubmissionListItem) => status === 'all' || (status === 'pending' ? item.status === 'pending' : item.status !== 'pending')
  const groups = students.map(student => ({ ...student, filtered: student.items.filter(item =>
    matchesStatus(item) && (typeFilter === 'all' || item.type === typeFilter) &&
    (caseFilter === 'all' || item.group?.trim() === caseFilter) &&
    (!query || [student.name, student.no, item.title, item.group, item.sub].join(' ').toLowerCase().includes(query)))
  })).filter(student => student.filtered.length > 0)
  const gradeStudents = students.filter(student =>
    `${student.name} ${student.no}`.toLowerCase().includes(gradeKeyword.trim().toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name, 'zh-CN') || a.no.localeCompare(b.no))
  const openGrade = (id: number) => Taro.navigateTo({ url: `/pages/teacher-grade/index?id=${id}` })
  const resetGroups = () => { setExpanded(''); setVisible(20); setWorkLimit(10) }

  const handleDelete = (id: number) => {
    Taro.showModal({ title: '删除作业', content: '确定删除这条作业吗？删除后学生端也将不再显示。',
      confirmText: '删除', confirmColor: '#c0654f', success: async result => {
        if (!result.confirm) return
        try {
          await deleteSubmission(id)
          Taro.showToast({ title: '已删除', icon: 'success' })
          load()
        } catch { Taro.showToast({ title: '删除失败', icon: 'none' }) }
      },
    })
  }

  const exportGrades = async () => {
    if (!gradeStudents.length) return
    const csv = gradebookCsv(gradeStudents)
    if (Taro.getEnv() === Taro.ENV_TYPE.WEB && typeof document !== 'undefined') {
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }))
      const link = document.createElement('a')
      link.href = url
      link.download = `知愈心理-成绩册-${new Date().toISOString().slice(0, 10)}.csv`
      document.body.appendChild(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } else {
      await Taro.setClipboardData({ data: csv })
      Taro.showToast({ title: '成绩已复制，可粘贴到表格', icon: 'none' })
    }
  }

  const renderWork = (item: SubmissionListItem) => (
    <Card key={item.id} className="shadow-none"><CardContent className="p-3">
      <View className="flex flex-row justify-between items-center gap-2 mb-2">
        <Badge variant="secondary">{TYPE_LABEL[item.type]}</Badge>
        <Text className={`block text-xs ${item.status === 'pending' ? 'text-destructive' : 'text-primary'}`}>
          {item.status === 'pending' ? (item.type === 'mood' ? '待查看' : '待批改') : item.status === 'reviewed' ? '已查看' : `教师评分 ${item.score ?? '—'}`}
        </Text>
      </View>
      <Text className="block text-sm font-medium text-foreground break-all">{item.title}</Text>
      <Text className="block text-xs text-muted-foreground mt-1">{formatTime(item.created_at)} 提交</Text>
      {item.status === 'graded' && item.comment && <Text className="block text-xs text-muted-foreground mt-2 break-all">教师评语：{item.comment}</Text>}
      <View className="flex flex-row items-center justify-between gap-2 mt-3">
        <Button variant="ghost" size="sm" onClick={() => handleDelete(item.id)}><Trash2 size={14} color="#9AA19A" /><Text className="text-xs text-muted-foreground">删除</Text></Button>
        <Button size="sm" variant={item.status === 'pending' ? 'default' : 'outline'} onClick={() => openGrade(item.id)}>
          {item.status === 'pending' ? (item.type === 'mood' ? '查看周记' : '开始批改') : '查看详情'}
        </Button>
      </View>
    </CardContent></Card>
  )

  const renderOverview = () => {
    if (!stats) {
      return (
        <View className="flex flex-col items-center gap-2 py-12">
          <ChartColumn size={36} color="#9AA19A" />
          <Text className="block text-sm text-muted-foreground">暂无统计数据</Text>
        </View>
      )
    }
    const { overview, byType, byStudent } = stats
    const total = overview.total || 1
    const maxType = Math.max(1, ...byType.map(t => t.count))

    return (
      <View className="flex flex-col gap-4">
        {/* 概览卡 */}
        <View className="grid grid-cols-2 gap-3">
          <Card>
            <CardContent className="p-4">
              <View className="flex flex-row items-center gap-2 mb-1">
                <Users size={16} color="#5B8C7B" />
                <Text className="block text-xs text-muted-foreground">参与学生</Text>
              </View>
              <Text className="block text-2xl font-bold text-foreground">{overview.studentCount}</Text>
              <Text className="block text-xs text-muted-foreground mt-1">人</Text>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <View className="flex flex-row items-center gap-2 mb-1">
                <FileCheck size={16} color="#5B8C7B" />
                <Text className="block text-xs text-muted-foreground">累计提交</Text>
              </View>
              <Text className="block text-2xl font-bold text-foreground">{overview.total}</Text>
              <Text className="block text-xs text-muted-foreground mt-1">份作业</Text>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <View className="flex flex-row items-center gap-2 mb-1">
                <Hourglass size={16} color="#C0654F" />
                <Text className="block text-xs text-muted-foreground">待处理</Text>
              </View>
              <Text className="block text-2xl font-bold text-foreground">{overview.pending}</Text>
              <Text className="block text-xs text-muted-foreground mt-1">份待批改/查看</Text>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <View className="flex flex-row items-center gap-2 mb-1">
                <Star size={16} color="#5B8C7B" />
                <Text className="block text-xs text-muted-foreground">平均分</Text>
              </View>
              <Text className="block text-2xl font-bold text-foreground">{overview.avgScore || '—'}</Text>
              <Text className="block text-xs text-muted-foreground mt-1">已批改作业</Text>
            </CardContent>
          </Card>
        </View>

        {/* 处理进度 */}
        <Card>
          <CardContent className="p-4">
            <View className="flex flex-row items-center gap-2 mb-3">
              <ChartBarBig size={16} color="#5B8C7B" />
              <Text className="block text-base font-semibold text-foreground">作业处理进度</Text>
            </View>
            <View className="flex flex-col gap-3">
              <View>
                <View className="flex flex-row items-center justify-between mb-1">
                  <Text className="block text-sm text-foreground">已处理 ({overview.graded + overview.reviewed}/{total})</Text>
                  <Text className="block text-xs text-muted-foreground">{Math.round(((overview.graded + overview.reviewed) / total) * 100)}%</Text>
                </View>
                <Progress value={Math.round(((overview.graded + overview.reviewed) / total) * 100)} />
              </View>
              <View>
                <View className="flex flex-row items-center justify-between mb-1">
                  <Text className="block text-sm text-foreground">待处理 ({overview.pending}/{total})</Text>
                  <Text className="block text-xs text-muted-foreground">{Math.round((overview.pending / total) * 100)}%</Text>
                </View>
                <Progress value={Math.round((overview.pending / total) * 100)} />
              </View>
            </View>
          </CardContent>
        </Card>

        {/* 各类型完成分布 */}
        <Card>
          <CardContent className="p-4">
            <View className="flex flex-row items-center gap-2 mb-3">
              <ChartBarBig size={16} color="#5B8C7B" />
              <Text className="block text-base font-semibold text-foreground">各类练习完成分布</Text>
            </View>
            <View className="flex flex-col gap-4">
              {byType.map((t) => (
                <View key={t.type}>
                  <View className="flex flex-row items-center justify-between mb-1">
                    <View className="flex flex-row items-center gap-2">
                      <Text className="block text-sm text-foreground">{t.label}</Text>
                      <Text className="block text-xs text-muted-foreground">{t.count} 份</Text>
                    </View>
                    <Badge variant="secondary">{Math.round((t.count / total) * 100)}%</Badge>
                  </View>
                  <Progress value={Math.round((t.count / maxType) * 100)} />
                </View>
              ))}
            </View>
          </CardContent>
        </Card>

        {/* 学生完成榜 */}
        <Card>
          <CardContent className="p-4">
            <View className="flex flex-row items-center gap-2 mb-3">
              <Users size={16} color="#5B8C7B" />
              <Text className="block text-base font-semibold text-foreground">学生完成榜</Text>
            </View>
            {byStudent.length === 0 ? (
              <Text className="block text-sm text-muted-foreground py-4 text-center">暂无学生提交</Text>
            ) : (
              <View className="flex flex-col gap-3">
                {byStudent.map((s, i) => (
                  <View key={s.name} className="flex flex-row items-center gap-3">
                    <View className="w-6 flex items-center justify-center">
                      <Text className="block text-sm font-semibold text-muted-foreground">{i + 1}</Text>
                    </View>
                    <View className="flex-1">
                      <View className="flex flex-row items-center justify-between mb-1">
                        <View className="flex flex-row items-center gap-2 min-w-0">
                          <Text className="block text-sm text-foreground">{s.name}</Text>
                          {s.no ? (
                            <View className="rounded-md px-1 py-1" style={{ backgroundColor: 'rgba(91,140,123,0.12)' }}>
                              <Text className="block text-xs" style={{ color: '#5B8C7B' }}>{s.no}</Text>
                            </View>
                          ) : null}
                        </View>
                        <View className="flex flex-row items-center gap-2">
                          {s.pending > 0 && (
                            <Text className="block text-xs" style={{ color: '#C0654F' }}>待处理 {s.pending}</Text>
                          )}
                          <Text className="block text-xs text-muted-foreground">{s.total} 份</Text>
                        </View>
                      </View>
                      <Progress value={Math.round((s.total / (byStudent[0].total || 1)) * 100)} />
                    </View>
                  </View>
                ))}
              </View>
            )}
          </CardContent>
        </Card>
      </View>
    )
  }



  return (
    <View className="min-h-screen bg-page pb-8">
      <View className="bg-primary px-4 pt-5 pb-4"><View className="flex flex-row items-center justify-between gap-3">
        <View><Text className="block text-white text-xl font-semibold">教师工作台</Text><Text className="block text-white text-xs mt-1 opacity-85">按学生整理作业，集中查看成绩</Text></View>
        <Button variant="ghost" size="icon" onClick={() => { setRole('student'); Taro.switchTab({ url: '/pages/index/index' }) }}><LogOut size={18} color="#ffffff" /></Button>
      </View></View>
      <View className="px-4 pt-4">
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="w-full flex">
            <TabsTrigger className="flex-1 px-2" value="work">作业批改</TabsTrigger>
            <TabsTrigger className="flex-1 px-2" value="grades">成绩册</TabsTrigger>
            <TabsTrigger className="flex-1 px-2" value="overview">数据概览</TabsTrigger>
          </TabsList>
          {loading ? <View className="flex flex-col gap-3 pt-4"><Skeleton className="h-20 w-full rounded-xl" /><Skeleton className="h-20 w-full rounded-xl" /></View> : error ? (
            <Card className="mt-4"><CardContent className="p-6 flex flex-col items-center gap-3"><Text className="block text-sm text-muted-foreground">暂时无法读取作业，请重试</Text><Button onClick={load}>重新加载</Button></CardContent></Card>
          ) : <>
            <TabsContent value="work">
              <View className="rounded-xl bg-secondary px-3 py-3 mt-3 mb-3"><Text className="block text-sm text-primary">待处理 {pendingCount} 份 · 涉及 {pendingStudents} 名学生</Text></View>
              <Input value={keyword} placeholder="搜索姓名、学号或作业名称" className="bg-card mb-3" onInput={event => { setKeyword(event.detail.value); resetGroups() }} />
              <Tabs value={status} onValueChange={value => { setStatus(value); resetGroups() }}><TabsList className="w-full flex mb-3">
                <TabsTrigger className="flex-1 px-2" value="pending">待处理</TabsTrigger><TabsTrigger className="flex-1 px-2" value="processed">已处理</TabsTrigger><TabsTrigger className="flex-1 px-2" value="all">全部</TabsTrigger>
              </TabsList></Tabs>
              <View className="grid grid-cols-2 gap-2 mb-2">
                <Select value={typeFilter} onValueChange={value => { setTypeFilter(value as SubmissionType | 'all'); setCaseFilter('all'); resetGroups() }}>
                  <SelectTrigger className="w-full bg-card"><SelectValue>{typeFilter === 'all' ? '全部练习类型' : TYPE_LABEL[typeFilter]}</SelectValue></SelectTrigger>
                  <SelectContent><SelectItem value="all">全部练习类型</SelectItem>{[...EXERCISE_TYPES, 'mood' as SubmissionType].map(type => <SelectItem key={type} value={type}>{TYPE_LABEL[type]}</SelectItem>)}</SelectContent>
                </Select>
                <Select value={caseFilter} onValueChange={value => { setCaseFilter(value); resetGroups() }}>
                  <SelectTrigger className="w-full bg-card overflow-hidden"><SelectValue className="truncate block">{caseFilter === 'all' ? '全部案例/主题' : caseFilter}</SelectValue></SelectTrigger>
                  <SelectContent><SelectItem value="all">全部案例/主题</SelectItem>{cases.map(name => <SelectItem key={name} value={name}>{name}</SelectItem>)}</SelectContent>
                </Select>
              </View>
              <View className="flex flex-row items-center justify-between gap-2 mb-2"><Text className="block text-xs text-muted-foreground">{groups.length} 名学生 · {groups.reduce((sum, student) => sum + student.filtered.length, 0)} 份作业</Text><Button variant="ghost" size="sm" onClick={() => setExpanded('')}>全部收起</Button></View>
              <Accordion type="single" collapsible value={expanded} onValueChange={value => { setExpanded(value); setWorkLimit(10) }} className="flex flex-col gap-3">
                {groups.slice(0, visible).map(student => (
                  <AccordionItem key={student.key} value={student.key} className="rounded-xl border border-border bg-card overflow-hidden">
                    <AccordionTrigger className="px-3 gap-2">
                      <View className="min-w-0 flex-1"><Text className="block text-base font-semibold text-foreground break-all">{student.name}</Text><Text className="block text-xs text-muted-foreground mt-1 break-all">{studentLabel(student.no)}</Text></View>
                      <View className="shrink-0 text-right"><Text className="block text-xs text-primary">{status === 'pending' ? '待处理' : status === 'processed' ? '已处理' : '筛选结果'} {student.filtered.length}份</Text><Text className="block text-xs text-muted-foreground mt-1">累计提交 {student.items.length}份</Text></View>
                    </AccordionTrigger>
                    <AccordionContent className="px-3">
                      <View className="flex flex-col gap-2 bg-secondary rounded-lg p-2">{student.filtered.slice(0, workLimit).map(renderWork)}{student.filtered.length > workLimit && <Button variant="outline" size="sm" onClick={() => setWorkLimit(value => value + 10)}>再显示10份作业</Button>}</View>
                      <Button variant="link" className="w-full mt-1" onClick={() => { setGradeKeyword(student.no || student.name); setGradeExpanded(student.key); setGradeVisible(students.length); setTab('grades'); setWorkLimit(10) }}>查看该生成绩与全部作业</Button>
                    </AccordionContent>
                  </AccordionItem>
                ))}
              </Accordion>
              {!groups.length && <EmptyState text={all.length ? '没有符合筛选条件的作业' : '暂无学生提交作业'} />}
              {groups.length > visible && <Button className="w-full mt-4" variant="outline" onClick={() => setVisible(value => value + 20)}>加载更多学生</Button>}
            </TabsContent>
            <TabsContent value="grades">
              <View className="flex flex-row items-center justify-between gap-2 mt-3 mb-3">
                <View><Text className="block text-base font-semibold">学生成绩</Text><Text className="block text-xs text-muted-foreground mt-1">共 {gradeStudents.length} 名学生</Text></View>
                <Button size="sm" variant="outline" disabled={!gradeStudents.length} onClick={exportGrades}>{Taro.getEnv() === Taro.ENV_TYPE.WEB ? '导出成绩表' : '复制成绩表'}</Button>
              </View>
              <Input value={gradeKeyword} placeholder="搜索姓名或学号" className="bg-card mb-3" onInput={event => { setGradeKeyword(event.detail.value); setGradeVisible(20); setGradeExpanded('') }} />
              <Text className="block text-xs text-muted-foreground mb-3">仅统计教师已评分作业；未批改不计零分，周记不参与均分。</Text>
              <Accordion type="single" collapsible value={gradeExpanded} onValueChange={value => { setGradeExpanded(value); setWorkLimit(10) }} className="flex flex-col gap-3">
                {gradeStudents.slice(0, gradeVisible).map(student => (
                  <AccordionItem key={student.key} value={student.key} className="rounded-xl border border-border bg-card overflow-hidden">
                    <AccordionTrigger className="px-3 gap-2">
                      <View className="min-w-0 flex-1"><Text className="block text-base font-semibold text-foreground break-all">{student.name}</Text><Text className="block text-xs text-muted-foreground mt-1 break-all">{studentLabel(student.no)}</Text><Text className="block text-xs text-muted-foreground mt-1">已评分 {scoredWork(student.items).length} / 已交 {student.items.filter(item => item.type !== 'mood').length}份</Text></View>
                      <View className="shrink-0 text-right"><Text className="block text-xl font-semibold text-primary">{averageScore(student.items)}</Text><Text className="block text-xs text-muted-foreground mt-1">教师均分</Text></View>
                    </AccordionTrigger>
                    <View className="grid grid-cols-3 gap-1 px-3 pb-3">{EXERCISE_TYPES.map(type => {
                      const items = student.items.filter(item => item.type === type)
                      return <View key={type} className="rounded-lg bg-secondary p-2 text-center"><Text className="block text-xs text-muted-foreground">{TYPE_LABEL[type]}</Text><Text className="block text-base font-semibold text-primary mt-1">{averageScore(items)}</Text><Text className="block text-xs text-muted-foreground mt-1">已评{scoredWork(items).length}/已交{items.length}</Text></View>
                    })}</View>
                    <AccordionContent className="px-3"><Text className="block text-sm font-medium mb-2">全部作业明细 · {student.items.length}份</Text><View className="flex flex-col gap-2">{student.items.slice(0, workLimit).map(renderWork)}</View>{student.items.length > workLimit && <Button variant="outline" className="w-full mt-3" onClick={() => setWorkLimit(value => value + 10)}>再显示10份作业</Button>}</AccordionContent>
                  </AccordionItem>
                ))}
              </Accordion>
              {!gradeStudents.length && <EmptyState text={all.length ? '未找到该学生' : '暂无学生提交作业'} />}
              {gradeStudents.length > gradeVisible && <Button className="w-full mt-4" variant="outline" onClick={() => setGradeVisible(value => value + 20)}>加载更多学生</Button>}
            </TabsContent>
            <TabsContent value="overview">{renderOverview()}</TabsContent>
          </>}
        </Tabs>
      </View>
    </View>
  )
}

function EmptyState({ text }: { text: string }) {
  return <View className="flex flex-col items-center gap-2 py-12"><ClipboardCheck size={32} color="#9AA19A" /><Text className="block text-sm text-muted-foreground">{text}</Text></View>
}
