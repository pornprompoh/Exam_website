import { looksLikeCode, normalizeNewlines } from '../../../shared/lib/questionFormatHelper'
import { resolveIncomingOptionShuffle } from '../../../shared/lib/optionLockHelper'
import { stripChoicePrefix, stripQuestionNumberPrefix } from '../../admin-ai/shared/utils/examTextFormatUtils'

export const BULK_IMPORT_MAGIC_PROMPT = `ทำหน้าที่เป็นผู้เชี่ยวชาญด้านการแปลงข้อสอบ ช่วยอ่านโจทย์และตัวเลือกทั้งหมดจากรูปภาพหรือข้อความต้นฉบับนี้ โดยตัดลายน้ำ หัวกระดาษ และส่วนที่ไม่เกี่ยวข้องออก อ่านเรียงข้อให้ถูกต้อง และพิมพ์แปลงออกมาเป็นข้อความตามฟอร์แมตด้านล่างนี้เท่านั้น (ห้ามใส่ข้อความเกริ่นนำหรือท้ายบท):

กฎสำคัญในการจัดบรรทัดและตัวเลือก:
- คงการขึ้นบรรทัดใหม่ตามต้นฉบับเสมอสำหรับบทสนทนา (เช่น Situation:, A:, B:), บทความหลายย่อหน้า, ข้อย่อย/เงื่อนไข (1., 2., I., II.), คำอธิบายเฉลยแบบเป็นขั้นตอน และบล็อกโค้ด ห้ามยุบรวมทุกบรรทัดเป็นบรรทัดเดียว
- ตัดเลขข้อหน้าโจทย์เดิมออก (ใช้เลขลำดับตามฟอร์แมตเฉพาะบรรทัดแรกของข้อ) และห้ามใส่ตัวอักษรหรือเลขนำหน้าซ้ำในเนื้อหาตัวเลือก (เช่น ห้ามเขียน A. ก. ... หรือ A. 1. ...) เพื่อให้ระบบสลับชอยส์ทำงานได้ถูกต้อง
- คงข้อความและลำดับตัวเลือกที่อ้างอิงชอยส์อื่น (เช่น ถูกทุกข้อ, ผิดทุกข้อ, ไม่มีข้อใดถูก, ข้อ ก และ ข ถูก, Both A and B) ตามต้นฉบับ ห้ามดัดแปลงข้อความอ้างอิงจนความหมายเพี้ยน` + `

1. [พิมพ์โจทย์คำถามที่นี่ สามารถขึ้นบรรทัดใหม่ได้ตามต้นฉบับ]
A. [พิมพ์ตัวเลือกแรก (รองรับหลายบรรทัดหากมีโค้ดหรือบทสนทนา)]
B. [พิมพ์ตัวเลือกที่สอง]
C. [พิมพ์ตัวเลือกที่สาม]
D. [พิมพ์ตัวเลือกที่สี่]
ANS: [ใส่เฉลยเป็น A, B, C หรือ D หากไม่มีเฉลยให้ใส่ A]
EXP: [พิมพ์คำอธิบายเฉลยหากมี สามารถขึ้นบรรทัดใหม่เป็นขั้นตอนได้ ถ้าไม่มีให้เว้นว่างไว้]
---
(ใช้เครื่องหมาย --- คั่นระหว่างข้อเสมอ)`

function finalizeSectionText(lines) {
  const joined = lines.join('\n')
  return normalizeNewlines(joined, { preserveIndent: looksLikeCode(joined) })
}

export function parseBulkImportText(rawText) {
  const normalizedInput = String(rawText || '').replace(/\r\n?/g, '\n')
  const blocks = normalizedInput
    .split(/^\s*---+\s*$/m)
    .map((b) => b.trim())
    .filter((b) => b.length > 10)

  const parsedList = []

  blocks.forEach((block) => {
    try {
      const rawLines = block.split('\n')
      const questionLines = []
      const optionGroups = []
      const explanationLines = []
      let correctIdx = 0
      let section = 'question' // 'question' | 'option' | 'explanation'

      for (const rawLine of rawLines) {
        const trimmedLine = rawLine.replace(/^[ \t]+|[ \t]+$/g, '')

        if (!trimmedLine) {
          // Preserve intentional blank line between paragraphs inside active section
          if (section === 'question' && questionLines.length > 0) {
            questionLines.push('')
          } else if (section === 'option' && optionGroups.length > 0) {
            optionGroups[optionGroups.length - 1].push('')
          } else if (section === 'explanation' && explanationLines.length > 0) {
            explanationLines.push('')
          }
          continue
        }

        const optionMatch = trimmedLine.match(/^([A-D])\.\s*(.*)$/i)
        if (optionMatch && (questionLines.length > 0 || optionGroups.length > 0)) {
          const letter = optionMatch[1].toUpperCase()
          const expectedNextLetter = ['A', 'B', 'C', 'D'][optionGroups.length]
          // Treat as a choice delimiter if it matches the next expected option A->B->C->D
          // (so dialogue like "A: ..." isn't mistaken, and "A." only starts option A when expected)
          if (letter === expectedNextLetter || (optionGroups.length > 0 && ['B', 'C', 'D'].includes(letter))) {
            section = 'option'
            const firstOptLine = stripChoicePrefix(optionMatch[2] || '')
            optionGroups.push([firstOptLine])
            continue
          }
        }

        if (/^ANS:\s*/i.test(trimmedLine)) {
          const ansStr = trimmedLine.replace(/^ANS:\s*/i, '').trim().charAt(0).toUpperCase()
          const mapping = { A: 0, B: 1, C: 2, D: 3 }
          if (mapping[ansStr] !== undefined) correctIdx = mapping[ansStr]
          section = 'answer'
          continue
        }

        if (/^EXP:\s*/i.test(trimmedLine)) {
          section = 'explanation'
          const firstExp = trimmedLine.replace(/^EXP:\s*/i, '').trim()
          if (firstExp) explanationLines.push(firstExp)
          continue
        }

        // Regular content line: preserve horizontal indent if code-like, otherwise trim leading/trailing horizontal space
        const preservedLine = looksLikeCode(rawLine) ? rawLine.replace(/[ \t]+$/g, '') : trimmedLine

        if (section === 'question') {
          if (questionLines.length === 0) {
            questionLines.push(stripQuestionNumberPrefix(preservedLine).cleanedText)
          } else {
            questionLines.push(preservedLine)
          }
        } else if (section === 'option' && optionGroups.length > 0) {
          optionGroups[optionGroups.length - 1].push(preservedLine)
        } else if (section === 'explanation') {
          explanationLines.push(preservedLine)
        }
      }

      const questionText = finalizeSectionText(questionLines)
      let opts = optionGroups.map((group) => {
        const text = finalizeSectionText(group)
        return stripChoicePrefix(text) || text
      })
      const explanationText = finalizeSectionText(explanationLines)

      while (opts.length < 4) opts.push('ไม่มีข้อมูลตัวเลือก')
      if (opts.length > 4) opts = opts.slice(0, 4)

      if (questionText) {
        const { shuffle_options, is_options_randomized } = resolveIncomingOptionShuffle(opts)
        parsedList.push({
          question_text: questionText,
          options: opts,
          correct_option: correctIdx,
          explanation: explanationText,
          shuffle_options,
          is_options_randomized
        })
      }
    } catch (err) {
      console.error('Parse Error on block:', block, err)
    }
  })

  return parsedList
}
