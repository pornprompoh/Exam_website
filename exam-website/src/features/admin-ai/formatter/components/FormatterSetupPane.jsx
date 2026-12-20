import { getGeminiModelLabel } from '../../../../shared/lib/geminiModels'
import {
  AlertTriangleIcon,
  CheckCircleIcon,
  SearchIcon
} from '../../../../shared/components/AdminIcons'

export default function FormatterSetupPane({
  allCategories,
  loadingCategories,
  selectedCategoryId,
  onCategoryChange,
  scope,
  onScopeChange,
  scanning,
  scanFetchedCount,
  scanError,
  prefilter,
  filteredCandidates,
  selectedCandidateIds,
  selectedBatchCount,
  candidateSearch,
  onCandidateSearchChange,
  onToggleCandidate,
  onSelectAllCandidates,
  onClearAllCandidates,
  onRescan,
  runError,
  activeModel,
  hasApiKey = true,
  onGoToSettings,
  categoryNameMap
}) {
  const { stats, candidates } = prefilter

  return (
    <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-zinc-200 dark:divide-[#272727] overflow-y-auto lg:overflow-hidden">
      {/* Left Independent Scroll Pane: Scope, Category & Summary */}
      <aside className="lg:col-span-5 lg:h-full lg:overflow-y-auto scrollbar-auto-fade p-5 sm:p-6 space-y-5 bg-zinc-50/50 dark:bg-[#141414]">
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="formatter-category-select" className="text-xs font-bold text-zinc-700 dark:text-zinc-200">
              1. เลือกหมวดวิชาที่ต้องการสแกน
            </label>
            <button
              type="button"
              onClick={() => onRescan?.(selectedCategoryId)}
              disabled={scanning || loadingCategories}
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 dark:hover:text-indigo-300 disabled:opacity-45 cursor-pointer"
            >
              {scanning ? 'กำลังสแกน...' : 'สแกนใหม่'}
            </button>
          </div>
          <select
            id="formatter-category-select"
            value={selectedCategoryId}
            disabled={loadingCategories || scanning}
            onChange={(e) => onCategoryChange?.(e.target.value)}
            className="w-full h-10 px-3 rounded-xl border border-zinc-200 dark:border-[#313131] bg-white dark:bg-[#1F1F1F] text-sm font-medium text-zinc-900 dark:text-zinc-100 outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-50 cursor-pointer"
          >
            <option value="ALL">ทุกหมวดวิชาในระบบ (รวมหมวดที่ซ่อนไว้)</option>
            {allCategories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
                {cat.is_active ? '' : ' [ซ่อนไว้]'} ({(cat.questionCount || 0).toLocaleString()} ข้อ)
              </option>
            ))}
          </select>
          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
            รองรับทั้งหมวดที่เปิดใช้งานและหมวดที่ซ่อนไว้ ดึงเฉพาะ id, โจทย์, เฉลย และตัวเลือกแบบแบ่งหน้าเพื่อไม่ให้หน้าเว็บค้าง
          </p>
        </div>

        <fieldset className="space-y-2.5">
          <legend className="text-xs font-bold text-zinc-700 dark:text-zinc-200">
            2. ขอบเขตช่องที่ต้องการตรวจ
          </legend>
          <div className="grid grid-cols-1 gap-2">
            <label
              className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${
                scope === 'question_explanation'
                  ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-500/10'
                  : 'border-zinc-200 dark:border-[#272727] bg-white dark:bg-[#181818] hover:border-zinc-300 dark:hover:border-[#313131]'
              }`}
            >
              <input
                type="radio"
                name="formatter-scope"
                value="question_explanation"
                checked={scope === 'question_explanation'}
                onChange={() => onScopeChange?.('question_explanation')}
                className="mt-0.5 accent-indigo-600 cursor-pointer"
              />
              <div className="min-w-0">
                <p className="text-xs font-bold text-zinc-900 dark:text-zinc-100">โจทย์ + คำอธิบายเฉลย (แนะนำ)</p>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 leading-relaxed">
                  ประหยัด Token สูงสุด เน้นตรวจบทสนทนา บทความ ข้อย่อย และคำอธิบายเฉลย
                </p>
              </div>
            </label>

            <label
              className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${
                scope === 'all'
                  ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-500/10'
                  : 'border-zinc-200 dark:border-[#272727] bg-white dark:bg-[#181818] hover:border-zinc-300 dark:hover:border-[#313131]'
              }`}
            >
              <input
                type="radio"
                name="formatter-scope"
                value="all"
                checked={scope === 'all'}
                onChange={() => onScopeChange?.('all')}
                className="mt-0.5 accent-indigo-600 cursor-pointer"
              />
              <div className="min-w-0">
                <p className="text-xs font-bold text-zinc-900 dark:text-zinc-100">ทั้งหมดรวมตัวเลือกคำตอบ</p>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 leading-relaxed">
                  ตรวจเพิ่มช่องตัวเลือก (เช่น ตัวเลือกที่มีโค้ดหลายคำสั่งหรือบทสนทนา)
                </p>
              </div>
            </label>
          </div>
        </fieldset>

        <div className="rounded-2xl border border-zinc-200 dark:border-[#272727] bg-white dark:bg-[#181818] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold text-zinc-800 dark:text-zinc-200">
              ผลคัดกรองฝั่งเครื่อง (ฟรี · ยังไม่ยิง API)
            </h3>
            <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-[#272727] text-zinc-600 dark:text-zinc-300">
              {getGeminiModelLabel(activeModel)}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-xl border border-zinc-200 dark:border-[#272727] bg-zinc-50 dark:bg-[#1F1F1F] p-3">
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">สแกนทั้งหมด</p>
              <p className="mt-0.5 text-lg font-bold font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                {stats.totalScanned.toLocaleString()}
              </p>
            </div>
            <div className="rounded-xl border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/70 dark:bg-indigo-500/10 p-3">
              <p className="text-[11px] text-indigo-700 dark:text-indigo-300">เข้าข่ายต้องตรวจ</p>
              <p className="mt-0.5 text-lg font-bold font-mono tabular-nums text-indigo-900 dark:text-indigo-100">
                {stats.candidateCount.toLocaleString()}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg bg-zinc-50 dark:bg-[#1F1F1F] border border-zinc-200/80 dark:border-[#272727] py-2 px-1.5">
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">โจทย์</p>
              <p className="text-sm font-bold font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                {stats.questionFieldCount.toLocaleString()}
              </p>
            </div>
            <div className="rounded-lg bg-zinc-50 dark:bg-[#1F1F1F] border border-zinc-200/80 dark:border-[#272727] py-2 px-1.5">
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">คำอธิบาย</p>
              <p className="text-sm font-bold font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                {stats.explanationFieldCount.toLocaleString()}
              </p>
            </div>
            <div className="rounded-lg bg-zinc-50 dark:bg-[#1F1F1F] border border-zinc-200/80 dark:border-[#272727] py-2 px-1.5">
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">ตัวเลือก</p>
              <p className="text-sm font-bold font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                {stats.optionsFieldCount.toLocaleString()}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-emerald-200/80 dark:border-emerald-500/25 bg-emerald-50/60 dark:bg-emerald-500/10 px-3 py-2.5 text-xs text-emerald-900 dark:text-emerald-200 flex items-center justify-between gap-2">
            <span>จำนวนรอบที่จะยิง (25 ข้อ/Request)</span>
            <strong className="font-mono tabular-nums text-sm">
              {selectedBatchCount.toLocaleString()} รอบ ({selectedCandidateIds.length.toLocaleString()} ข้อ)
            </strong>
          </div>
        </div>

        {!hasApiKey && (
          <div className="rounded-xl border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-[#131209] p-3 text-xs text-amber-950 dark:text-amber-200 flex items-start justify-between gap-2.5">
            <div className="flex items-start gap-2 min-w-0">
              <AlertTriangleIcon className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <span className="leading-relaxed">
                ยังไม่ได้ตั้งค่า Gemini API Key (คัดกรองฟรีฝั่งเครื่องได้ แต่ต้องตั้งค่าคีย์ก่อนส่งให้ AI)
              </span>
            </div>
            <button
              type="button"
              onClick={onGoToSettings}
              className="shrink-0 h-7 px-2.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold cursor-pointer transition-colors"
            >
              ตั้งค่าคีย์
            </button>
          </div>
        )}

        {(scanError || runError) && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 dark:border-rose-500/35 bg-rose-50 dark:bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-200 flex items-start gap-2"
          >
            <AlertTriangleIcon className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="leading-relaxed">{scanError || runError}</span>
          </div>
        )}
      </aside>

      {/* Right Independent Scroll Pane: Pre-filtered Candidate Checklist */}
      <section className="lg:col-span-7 lg:h-full lg:overflow-y-auto scrollbar-auto-fade p-5 sm:p-6 space-y-4 min-w-0">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div>
            <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
              รายการที่คัดกรองได้ ({candidates.length.toLocaleString()} ข้อ)
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              ติ๊กเลือกออกได้ก่อนกดเริ่มส่งให้ AI (ส่งเฉพาะช่องที่ติดป้ายในแต่ละข้อเท่านั้น)
            </p>
          </div>

          {candidates.length > 0 && (
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onSelectAllCandidates}
                className="h-8 px-2.5 rounded-lg border border-zinc-200 dark:border-[#313131] bg-zinc-50 hover:bg-zinc-100 dark:bg-[#1F1F1F] dark:hover:bg-[#272727] text-xs font-semibold text-zinc-700 dark:text-zinc-200 cursor-pointer"
              >
                เลือกทั้งหมด
              </button>
              <button
                type="button"
                onClick={onClearAllCandidates}
                className="h-8 px-2.5 rounded-lg border border-zinc-200 dark:border-[#313131] bg-zinc-50 hover:bg-zinc-100 dark:bg-[#1F1F1F] dark:hover:bg-[#272727] text-xs font-semibold text-zinc-600 dark:text-zinc-300 cursor-pointer"
              >
                ล้างทั้งหมด
              </button>
            </div>
          )}
        </div>

        {candidates.length > 0 && (
          <div className="relative">
            <SearchIcon className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={candidateSearch}
              onChange={(e) => onCandidateSearchChange?.(e.target.value)}
              placeholder="ค้นหาข้อความในรายการที่คัดกรองได้..."
              className="w-full h-9 pl-9 pr-3 rounded-xl border border-zinc-200 dark:border-[#272727] bg-zinc-50 dark:bg-[#1F1F1F] text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        )}

        {scanning ? (
          <div className="rounded-2xl border border-zinc-200 dark:border-[#272727] bg-zinc-50 dark:bg-[#1F1F1F] p-10 text-center space-y-2">
            <div className="w-8 h-8 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
              กำลังดึงข้อมูลข้อสอบแบบแบ่งหน้า...
            </p>
            <p className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
              โหลดแล้ว {scanFetchedCount.toLocaleString()} ข้อ
            </p>
          </div>
        ) : candidates.length === 0 ? (
          <div className="rounded-2xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/50 dark:bg-emerald-500/10 p-8 text-center space-y-2">
            <div className="w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 flex items-center justify-center mx-auto">
              <CheckCircleIcon className="w-5 h-5" />
            </div>
            <p className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
              ไม่พบข้อสอบที่เข้าข่ายขาดการขึ้นบรรทัดใหม่
            </p>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 max-w-md mx-auto leading-relaxed">
              สแกนครบ {stats.totalScanned.toLocaleString()} ข้อแล้ว ไม่จำเป็นต้องใช้โควตา Gemini API ในขอบเขตนี้
            </p>
          </div>
        ) : filteredCandidates.length === 0 ? (
          <div className="rounded-2xl border border-zinc-200 dark:border-[#272727] bg-zinc-50 dark:bg-[#1F1F1F] p-8 text-center text-xs text-zinc-500 dark:text-zinc-400">
            ไม่พบรายการที่ตรงกับคำค้นหา &ldquo;{candidateSearch}&rdquo;
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredCandidates.map((cand) => {
              const isChecked = selectedCandidateIds.includes(cand.id)
              const catLabel = selectedCategoryId === 'ALL' ? categoryNameMap[cand.question?.category_id] : ''
              return (
                <label
                  key={cand.id}
                  className={`flex items-start gap-3 p-3.5 rounded-xl border transition-colors cursor-pointer min-w-0 ${
                    isChecked
                      ? 'border-indigo-400 dark:border-indigo-500/50 bg-indigo-50/40 dark:bg-indigo-500/10'
                      : 'border-zinc-200 dark:border-[#272727] bg-white dark:bg-[#181818] opacity-65'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onChange={() => onToggleCandidate?.(cand.id)}
                    className="w-4 h-4 mt-0.5 accent-indigo-600 rounded cursor-pointer shrink-0"
                  />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-mono text-zinc-400 dark:text-zinc-500">
                        #{cand.index + 1}
                      </span>
                      {catLabel && (
                        <span className="rounded-md bg-zinc-100 dark:bg-[#272727] px-1.5 py-0.5 text-[11px] font-medium text-zinc-600 dark:text-zinc-300 truncate max-w-44">
                          {catLabel}
                        </span>
                      )}
                      {cand.flaggedFields.map((field) => (
                        <span
                          key={field}
                          className="rounded-md bg-indigo-100/80 dark:bg-indigo-500/20 text-indigo-800 dark:text-indigo-300 px-1.5 py-0.5 text-[11px] font-semibold"
                        >
                          {field === 'question_text' ? 'โจทย์' : field === 'explanation' ? 'คำอธิบาย' : 'ตัวเลือก'}
                        </span>
                      ))}
                    </div>

                    <p className="text-xs font-medium text-zinc-800 dark:text-zinc-200 line-clamp-2 break-words [overflow-wrap:anywhere] leading-relaxed">
                      {cand.question?.question_text}
                    </p>

                    {cand.allReasons.length > 0 && (
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-snug">
                        เหตุผลคัดกรอง: {cand.allReasons.join(' · ')}
                      </p>
                    )}
                  </div>
                </label>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}
