import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { listEditions } from '../api/editionApi'
import {
  createCategory,
  deleteCategory,
  listCategories,
  updateCategory,
} from '../api/personalizationApi'
import { approveCategorySourceSuggestion, listSources, suggestCategorySources } from '../api/sourceApi'
import { Btn } from '../components/common/Btn'
import { Modal } from '../components/common/Modal'
import { OverflowMenu } from '../components/common/OverflowMenu'
import { PageShell } from '../components/layout/PageShell'
import { useToast } from '../components/common/Toast'
import { useConfirm } from '../components/common/useConfirm'
import { usePermissions } from '../hooks/usePermissions'
import { apiErrorDetail } from '../utils/apiError'
import { isCommonCategoryName } from '../utils/newsTaxonomy'
import type { NewsCategory } from '../types/personalization'
import type { SourceSuggestionCandidate } from '../types/source'
import { sourceTypeLabel } from '../types/source'

interface CategoryForm {
  name: string
  edition_id: string
  sort_order: number
}

const emptyForm: CategoryForm = { name: '', edition_id: '', sort_order: 0 }

function formFor(category: NewsCategory): CategoryForm {
  return { name: category.name, edition_id: category.edition_id ?? '', sort_order: category.sort_order }
}

export function AdminCategoriesPage() {
  const { isAdmin } = usePermissions()
  const toast = useToast()
  const confirm = useConfirm()
  const qc = useQueryClient()
  const [showAdd, setShowAdd] = useState(false)
  const [editing, setEditing] = useState<NewsCategory | null>(null)
  const [form, setForm] = useState<CategoryForm>(emptyForm)
  const [suggestFor, setSuggestFor] = useState<NewsCategory | null>(null)
  const [candidates, setCandidates] = useState<SourceSuggestionCandidate[]>([])

  const { data: categories = [], isLoading } = useQuery({
    queryKey: ['categories'],
    queryFn: listCategories,
  })
  const { data: sources = [] } = useQuery({
    queryKey: ['sources'],
    queryFn: listSources,
  })

  const { data: editions = [] } = useQuery({
    queryKey: ['editions', 'all'],
    queryFn: () => listEditions(false),
  })

  // mint-server#249: the common three are found by name in server code, so only their order can change.
  function editionLabel(category: NewsCategory): string {
    if (isCommonCategoryName(category.name)) return '공통'
    return editions.find((edition) => edition.id === category.edition_id)?.name ?? '—'
  }

  const sourceCountByCategory = new Map<string, number>()
  for (const source of sources) {
    if (!source.is_active || !source.category_id) continue
    sourceCountByCategory.set(source.category_id, (sourceCountByCategory.get(source.category_id) ?? 0) + 1)
  }

  const create = useMutation({
    mutationFn: () =>
      createCategory({ name: form.name.trim(), edition_id: form.edition_id, sort_order: form.sort_order }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['categories'] })
      setShowAdd(false)
      setForm(emptyForm)
      toast('카테고리를 추가했습니다.')
    },
    onError: (e) => toast(apiErrorDetail(e) || '추가 실패', 'err'),
  })

  const update = useMutation({
    mutationFn: () =>
      updateCategory(editing!.id, { name: form.name.trim(), sort_order: form.sort_order }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['categories'] })
      setEditing(null)
      setForm(emptyForm)
      toast('카테고리를 수정했습니다.')
    },
    onError: (e) => toast(apiErrorDetail(e) || '수정 실패', 'err'),
  })

  const reactivate = useMutation({
    mutationFn: (id: string) => updateCategory(id, { is_active: true }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['categories'] })
      toast('카테고리를 활성화했습니다.')
    },
    onError: (e) => toast(apiErrorDetail(e) || '활성화 실패', 'err'),
  })

  const deactivate = useMutation({
    mutationFn: (id: string) => deleteCategory(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['categories'] })
      toast('카테고리를 비활성화했습니다.')
    },
    onError: (e) => toast(apiErrorDetail(e) || '비활성화 실패', 'err'),
  })

  const suggest = useMutation({
    mutationFn: (category: NewsCategory) => suggestCategorySources(category.id),
    onSuccess: (res) => setCandidates(res.candidates),
    onError: (e) => toast(apiErrorDetail(e) || '소스 제안 생성 실패', 'err'),
  })

  const approve = useMutation({
    mutationFn: (candidate: SourceSuggestionCandidate) =>
      approveCategorySourceSuggestion(suggestFor!.id, candidate),
    onSuccess: (_row, candidate) => {
      qc.invalidateQueries({ queryKey: ['sources'] })
      setCandidates((current) => current.filter((c) => c.url !== candidate.url))
      toast('소스를 승인했습니다.')
    },
    onError: (e) => toast(apiErrorDetail(e) || '승인 실패', 'err'),
  })

  function openSuggest(category: NewsCategory) {
    setSuggestFor(category)
    setCandidates([])
    suggest.mutate(category)
  }

  function closeSuggest() {
    setSuggestFor(null)
    setCandidates([])
  }

  function openAdd() {
    setForm(emptyForm)
    setShowAdd(true)
  }

  function openEdit(category: NewsCategory) {
    setEditing(category)
    setForm(formFor(category))
  }

  function closeModals() {
    setShowAdd(false)
    setEditing(null)
    setForm(emptyForm)
  }

  async function confirmDeactivate(category: NewsCategory) {
    const ok = await confirm({
      title: `"${category.name}" 카테고리를 비활성화할까요?`,
      body: category.post_count
        ? `이 카테고리를 쓰는 기사 ${category.post_count.toLocaleString('ko-KR')}건은 그대로 둡니다.`
        : undefined,
      confirmLabel: '비활성화',
      danger: true,
    })
    if (!ok) return
    deactivate.mutate(category.id)
  }

  // GET /categories currently returns active rows only; this covers inactive rows once the list includes them.
  async function confirmReactivate(category: NewsCategory) {
    if (!(await confirm({ title: `"${category.name}" 카테고리를 다시 활성화할까요?`, confirmLabel: '활성화' }))) return
    reactivate.mutate(category.id)
  }

  const editingCommon = editing != null && isCommonCategoryName(editing.name)
  const canSave = Boolean(form.name.trim() && (editing || form.edition_id))

  return (
    <PageShell
      section="관리 · 카테고리"
      title="카테고리 관리"
      lead="뉴스 분류에 쓰이는 카테고리를 만들고 정렬합니다."
      leadSingleLine
      actions={
        isAdmin ? (
          <Btn variant="primary" size="sm" icon="plus" onClick={openAdd}>
            카테고리 추가
          </Btn>
        ) : undefined
      }
    >
      <div className="tbl-wrap">
        <table className="tbl category-table">
          <thead>
            <tr>
              <th className="category-col-name">이름</th>
              <th className="category-col-edition">분야</th>
              <th className="num category-col-order">정렬순서</th>
              <th className="category-col-status">상태</th>
              <th
                className="num category-col-linked"
                title="AI 소스 제안으로 이 카테고리에 연결된 활성 소스 수입니다. 기존 소스는 카테고리 연결 전이라 포함되지 않습니다."
              >
                AI 제안 연결 소스
              </th>
              <th className="category-col-actions"><span className="sr-only">액션</span></th>
            </tr>
          </thead>
          <tbody>
            {isLoading && (
              <tr>
                <td colSpan={6}>로딩 중…</td>
              </tr>
            )}
            {!isLoading && categories.length === 0 && (
              <tr>
                <td colSpan={6} className="sources-empty-cell">
                  아직 만든 카테고리가 없습니다. "카테고리 추가"로 시작하세요.
                </td>
              </tr>
            )}
            {categories.map((category) => {
              const inactive = category.is_active === false
              return (
                <tr key={category.id} className={inactive ? 'is-inactive' : undefined}>
                  <td className="category-name" title={category.name}>{category.name}</td>
                  <td data-label="분야">{editionLabel(category)}</td>
                  <td className="num" data-label="정렬순서">{inactive ? '—' : category.sort_order}</td>
                  <td data-label="상태">
                    <span className={`badge ${inactive ? 'badge-unknown' : 'badge-mint'}`}>{inactive ? '비활성' : '활성'}</span>
                  </td>
                  <td className="num" data-label="AI 제안 연결 소스">{sourceCountByCategory.get(category.id) ?? 0}</td>
                  <td className="category-actions">
                    {!inactive && (
                      <Btn variant="soft" size="sm" onClick={() => openSuggest(category)}>
                        AI 소스 제안
                      </Btn>
                    )}
                    {isAdmin && (
                      <OverflowMenu
                        label={`${category.name} 메뉴`}
                        items={[
                          { key: 'edit', label: '수정', onClick: () => openEdit(category) },
                          ...(inactive
                            ? [
                                {
                                  key: 'activate',
                                  label: '활성화',
                                  disabled: reactivate.isPending,
                                  onClick: () => void confirmReactivate(category),
                                },
                              ]
                            : isCommonCategoryName(category.name)
                              ? []
                              : [
                                  {
                                    key: 'deactivate',
                                    label: '비활성화',
                                    danger: true,
                                    disabled: deactivate.isPending,
                                    onClick: () => void confirmDeactivate(category),
                                  },
                                ]),
                        ]}
                      />
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {(showAdd || editing) && (
        <Modal
          title={editing ? '카테고리 수정' : '카테고리 추가'}
          onClose={closeModals}
          footer={
            <>
              <Btn variant="outline" onClick={closeModals}>
                취소
              </Btn>
              <Btn
                variant="primary"
                onClick={() => (editing ? update.mutate() : create.mutate())}
                disabled={!canSave || create.isPending || update.isPending}
              >
                {create.isPending || update.isPending ? '저장 중…' : editing ? '저장' : '등록'}
              </Btn>
            </>
          }
        >
          <div className="field">
            <label htmlFor="category-name">이름</label>
            <input
              id="category-name"
              className="input"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              disabled={editingCommon}
              autoFocus
            />
            {editingCommon && (
              <p className="source-form-field-note">공통 카테고리는 이름을 바꿀 수 없습니다.</p>
            )}
          </div>
          <div className="field">
            <label htmlFor="category-edition">분야</label>
            {editing ? (
              <input id="category-edition" className="input" value={editionLabel(editing)} disabled />
            ) : (
              <select
                id="category-edition"
                className="input"
                value={form.edition_id}
                onChange={(e) => setForm({ ...form, edition_id: e.target.value })}
              >
                <option value="">분야를 선택하세요</option>
                {editions.map((edition) => (
                  <option key={edition.id} value={edition.id}>
                    {edition.name}
                  </option>
                ))}
              </select>
            )}
          </div>
          <div className="field">
            <label htmlFor="category-sort">정렬순서</label>
            <input
              id="category-sort"
              className="input"
              type="number"
              value={form.sort_order}
              onChange={(e) => setForm({ ...form, sort_order: Number(e.target.value) || 0 })}
            />
          </div>
        </Modal>
      )}

      {suggestFor && (
        <Modal
          title={`${suggestFor.name} 소스 제안`}
          wide
          onClose={closeSuggest}
          footer={
            <>
              <Btn
                variant="outline"
                icon="refresh"
                onClick={() => suggest.mutate(suggestFor)}
                disabled={suggest.isPending}
              >
                {suggest.isPending ? '생성 중…' : '다시 생성'}
              </Btn>
              <Btn variant="primary" onClick={closeSuggest}>
                닫기
              </Btn>
            </>
          }
        >
          {suggest.isPending && <p className="sources-empty-cell">소스 후보를 찾는 중…</p>}
          {!suggest.isPending && candidates.length === 0 && (
            <p className="sources-empty-cell">적절한 소스 후보를 찾지 못했습니다. "다시 생성"을 눌러보세요.</p>
          )}
          {!suggest.isPending && candidates.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {candidates.map((candidate) => {
                const approving = approve.isPending && approve.variables?.url === candidate.url
                return (
                  <article key={candidate.url} className="card card-pad">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                      <strong style={{ flex: 1 }}>{candidate.name}</strong>
                      <span className="pill">
                        {sourceTypeLabel(candidate.source_type)}
                      </span>
                    </div>
                    <a href={candidate.url} target="_blank" rel="noreferrer" className="mono">
                      {candidate.url}
                    </a>
                    <p style={{ margin: '8px 0' }}>{candidate.reason}</p>
                    <Btn
                      variant="primary"
                      size="sm"
                      onClick={() => approve.mutate(candidate)}
                      disabled={approving}
                    >
                      {approving ? '승인 중…' : '승인'}
                    </Btn>
                  </article>
                )
              })}
            </div>
          )}
        </Modal>
      )}
    </PageShell>
  )
}

