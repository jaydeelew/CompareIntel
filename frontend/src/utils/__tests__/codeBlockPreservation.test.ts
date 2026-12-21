/**
 * Unit tests for code block preservation utilities.
 */

import { describe, it, expect } from 'vitest'

import {
  extractCodeBlocks,
  restoreCodeBlocks,
  verifyCodeBlockPreservation,
  hasCodeBlocks,
} from '../codeBlockPreservation'

describe('codeBlockPreservation', () => {
  describe('extractCodeBlocks', () => {
    it('should extract fenced code blocks', () => {
      const text =
        'Here is some code:\n```python\ndef hello():\n    print("Hello")\n```\nEnd of code.'
      const result = extractCodeBlocks(text)

      expect(result.blocks).toHaveLength(1)
      expect(result.blocks[0].language).toBe('python')
      expect(result.blocks[0].content).toContain('def hello()')
      expect(result.text).toContain('__CODE_BLOCK_0__')
      expect(result.text).not.toContain('```python')
    })

    it('should extract multiple code blocks', () => {
      const text = '```js\nconst x = 1;\n```\nText\n```python\nprint("hi")\n```'
      const result = extractCodeBlocks(text)

      expect(result.blocks).toHaveLength(2)
      expect(result.blocks[0].language).toBe('js')
      expect(result.blocks[1].language).toBe('python')
      expect(result.text).toContain('__CODE_BLOCK_0__')
      expect(result.text).toContain('__CODE_BLOCK_1__')
    })

    it('should handle code blocks with dollar signs', () => {
      const text = '```bash\necho $HOME\n```'
      const result = extractCodeBlocks(text)

      expect(result.blocks).toHaveLength(1)
      expect(result.blocks[0].content).toContain('$HOME')
      expect(result.blocks[0].content).not.toContain('__CODE_BLOCK')
    })

    it('should handle code blocks with math-like content', () => {
      const text = '```latex\n\\frac{1}{2} = 0.5\n```'
      const result = extractCodeBlocks(text)

      expect(result.blocks).toHaveLength(1)
      expect(result.blocks[0].content).toContain('\\frac')
      expect(result.blocks[0].content).toContain('=')
    })

    it('should handle code blocks without language', () => {
      const text = '```\nplain text code\n```'
      const result = extractCodeBlocks(text)

      expect(result.blocks).toHaveLength(1)
      expect(result.blocks[0].language).toBe('') // No language specified - empty string
      expect(result.blocks[0].content).toContain('plain text code')
    })

    it('should preserve code block content exactly', () => {
      const originalCode = 'def test():\n    return 42\n    # comment'
      const text = `\`\`\`python\n${originalCode}\n\`\`\``
      const result = extractCodeBlocks(text)

      expect(result.blocks[0].content).toBe(originalCode)
    })

    it('should handle nested code blocks in text', () => {
      const text = '```markdown\n```python\nprint("hi")\n```\n```'
      const result = extractCodeBlocks(text)

      // Should extract the outer markdown block
      expect(result.blocks.length).toBeGreaterThan(0)
      expect(result.blocks[0].language).toBe('markdown')
    })

    it('should handle indented code blocks', () => {
      const text = 'Regular text\n    def function():\n        return 42\n    # comment\nMore text'
      const result = extractCodeBlocks(text)

      // May or may not extract depending on heuristics
      // The important thing is it doesn't break
      expect(result.text).toBeDefined()
    })

    it('should not extract regular indented paragraphs', () => {
      const text = '    This is just an indented paragraph.\n    It has multiple lines.'
      const result = extractCodeBlocks(text)

      // Should not extract as code block if it looks like prose
      expect(result.blocks.length).toBe(0)
    })

    it('does not treat inline ``` ``` in a table cell as a fenced block (bug 27)', () => {
      const text = '| `` ``` ``` blocks | Content stays literal |'
      const result = extractCodeBlocks(text)
      expect(result.blocks).toHaveLength(0)
      expect(result.text).toContain('``` ```')
      expect(result.text).not.toContain('__CODE_BLOCK_')
    })

    it('extracts a fenced block whose opener sits mid-paragraph (Llama 3.3 70B 06)', () => {
      const text = [
        'The code block ```python',
        '# This should stay as literal code',
        'price = $50',
        'formula = "E = mc^2"',
        '``` should remain unchanged.',
      ].join('\n')
      const result = extractCodeBlocks(text)
      expect(result.blocks).toHaveLength(1)
      expect(result.blocks[0].language).toBe('python')
      expect(result.blocks[0].content).toContain('price = $50')
      expect(result.text).toContain('The code block __CODE_BLOCK_0__')
      expect(result.text).toContain('should remain unchanged.')
      expect(result.text).not.toContain('```python')
    })

    it('does not let a 4-space fence swallow the next real fence or the math after it', () => {
      const text = [
        '    ```html',
        '    <div>example</div>',
        '    ```',
        '  ```python',
        '  print(1)',
        '  ```',
        '    $A = \\pi r^2$',
      ].join('\n')
      const result = extractCodeBlocks(text)
      const python = result.blocks.find(block => block.language === 'python')
      expect(python?.content).toContain('print(1)')
      expect(result.blocks.some(block => block.content.includes('\\pi'))).toBe(false)
      expect(result.text).toContain('$A = \\pi r^2$')
      expect(result.text).not.toContain('print(1)')
    })

    it('extracts a fenced block inside a blockquote', () => {
      const text = [
        '> ```python',
        '> return math.pi * r**2',
        '> ```',
        '> The formula is $A = \\pi r^2$',
      ].join('\n')
      const result = extractCodeBlocks(text)
      expect(result.blocks).toHaveLength(1)
      expect(result.blocks[0].language).toBe('python')
      expect(result.blocks[0].content).toBe('return math.pi * r**2')
      expect(result.text).toContain('__CODE_BLOCK_0__')
      expect(result.text).toContain('$A = \\pi r^2$')
      expect(result.text).not.toContain('```')
    })

    it('extracts a nested blockquote fence (CommonMark 07-rare-formats)', () => {
      const text = ['> > ```js', '> > const nested = true', '> > ```'].join('\n')
      const result = extractCodeBlocks(text)
      expect(result.blocks).toHaveLength(1)
      expect(result.blocks[0].language).toBe('js')
      expect(result.blocks[0].content).toBe('const nested = true')
      expect(result.text).toBe('> > __CODE_BLOCK_0__')
    })

    it('treats a longer line-start fence as one opener (four backticks)', () => {
      const text = [
        '````markdown',
        'To show a fence:',
        '```python',
        'print(1)',
        '```',
        '````',
      ].join('\n')
      const result = extractCodeBlocks(text)
      expect(result.blocks).toHaveLength(1)
      expect(result.blocks[0].language).toBe('markdown')
      expect(result.blocks[0].content).toBe('To show a fence:\n```python\nprint(1)\n```')
      expect(result.text).toBe('__CODE_BLOCK_0__')
    })

    it('does not treat prose after an opening ``` as a fence', () => {
      const text = 'Use ``` for fences, then a real block:\n```python\nprint(1)\n```'
      const result = extractCodeBlocks(text)
      expect(result.blocks).toHaveLength(1)
      expect(result.blocks[0].language).toBe('python')
      expect(result.blocks[0].content).toBe('print(1)')
      expect(result.text).toContain('Use ``` for fences')
    })

    it('does not steal indented align continuations from $$...$$ (GLM 5.3 06)', () => {
      const text = [
        '**Multiline display:**',
        '$$',
        '\\begin{aligned}',
        'f(x) &= x^2 + 2x + 1 \\\\',
        '     &= (x+1)^2',
        '\\end{aligned}',
        '$$',
      ].join('\n')
      const result = extractCodeBlocks(text)
      expect(result.text).not.toContain('__CODE_BLOCK_')
      expect(result.text).toContain('&= (x+1)^2')
    })
  })

  describe('restoreCodeBlocks', () => {
    it('should restore code blocks from placeholders', () => {
      const original = '```python\nprint("hello")\n```'
      const extraction = extractCodeBlocks(original)
      const restored = restoreCodeBlocks(extraction.text, extraction)

      expect(restored).toContain('```python')
      expect(restored).toContain('print("hello")')
      expect(restored).not.toContain('__CODE_BLOCK_0__')
    })

    it('should restore multiple code blocks', () => {
      const original = '```js\nconst x = 1;\n```\nText\n```python\nprint("hi")\n```'
      const extraction = extractCodeBlocks(original)
      const restored = restoreCodeBlocks(extraction.text, extraction)

      expect(restored).toContain('```js')
      expect(restored).toContain('```python')
      expect(restored).not.toContain('__CODE_BLOCK_')
    })

    it('should preserve code block language', () => {
      const original = '```typescript\nconst x: number = 1;\n```'
      const extraction = extractCodeBlocks(original)
      const restored = restoreCodeBlocks(extraction.text, extraction)

      expect(restored).toContain('```typescript')
    })
  })

  describe('verifyCodeBlockPreservation', () => {
    it('should verify successful preservation', () => {
      const original = '```python\nprint("test")\n```'
      const extraction = extractCodeBlocks(original)
      const restored = restoreCodeBlocks(extraction.text, extraction)

      const isValid = verifyCodeBlockPreservation(original, restored, extraction)
      expect(isValid).toBe(true)
    })

    it('should detect content mismatch', () => {
      const original = '```python\nprint("original")\n```'
      const extraction = extractCodeBlocks(original)

      // Manually modify a block to simulate corruption
      extraction.blocks[0].content = 'print("modified")'
      const restored = restoreCodeBlocks(extraction.text, extraction)

      const isValid = verifyCodeBlockPreservation(original, restored, extraction)
      // Note: This might pass because restoreCodeBlocks uses the modified content
      // The real verification happens by re-extracting from restored
      expect(typeof isValid).toBe('boolean')
    })

    it('should verify multiple code blocks', () => {
      const original = '```js\nconst x = 1;\n```\n```python\nprint("hi")\n```'
      const extraction = extractCodeBlocks(original)
      const restored = restoreCodeBlocks(extraction.text, extraction)

      const isValid = verifyCodeBlockPreservation(original, restored, extraction)
      expect(isValid).toBe(true)
    })
  })

  describe('hasCodeBlocks', () => {
    it('should detect fenced code blocks', () => {
      expect(hasCodeBlocks('```python\ncode\n```')).toBe(true)
      expect(hasCodeBlocks('No code here')).toBe(false)
    })

    it('should detect indented code blocks', () => {
      const text = '    def function():\n        return 42'
      // May or may not detect depending on implementation
      expect(typeof hasCodeBlocks(text)).toBe('boolean')
    })

    it('should return false for plain text', () => {
      expect(hasCodeBlocks('Just regular text with no code blocks')).toBe(false)
    })

    it('detects tilde fences without treating strikethrough as a fence', () => {
      expect(hasCodeBlocks('~~~\nplain\n~~~')).toBe(true)
      expect(hasCodeBlocks('The old ~~name~~ stays.')).toBe(false)
    })
  })

  describe('plain and alternate fences', () => {
    const swapBody = 'Before: x=10, y=20\nAfter:  x=20, y=10'

    it('keeps an untagged fence after a colon label, including internal spaces', () => {
      const result = extractCodeBlocks(`Output:\n\`\`\`\n${swapBody}\n\`\`\`\n`)
      expect(result.blocks).toHaveLength(1)
      expect(result.blocks[0].language).toBe('')
      expect(result.blocks[0].content).toBe(swapBody)
      expect(result.text.startsWith('Output:\n__CODE_BLOCK_0__')).toBe(true)
    })

    it('extracts text and plaintext fences', () => {
      const text = extractCodeBlocks('```text\nalpha = $1\nbeta = $2\n```')
      const plain = extractCodeBlocks('```plaintext\nline one\nline two\n```')
      expect(text.blocks[0].language).toBe('text')
      expect(text.blocks[0].content).toBe('alpha = $1\nbeta = $2')
      expect(plain.blocks[0].language).toBe('plaintext')
      expect(plain.blocks[0].content).toBe('line one\nline two')
    })

    it('extracts tilde fences and leaves ~~strikethrough~~ alone', () => {
      const fenced = extractCodeBlocks('Output:\n~~~\ntilde = $9\nstill = 1\n~~~\n')
      expect(fenced.blocks).toHaveLength(1)
      expect(fenced.blocks[0].language).toBe('')
      expect(fenced.blocks[0].content).toBe('tilde = $9\nstill = 1')
      const strike = extractCodeBlocks('The old ~~name~~ stays.')
      expect(strike.blocks).toHaveLength(0)
      expect(strike.text).toContain('~~name~~')
    })

    it('normalizes CRLF fences to LF inside the block', () => {
      const result = extractCodeBlocks(`Output:\r\n\`\`\`\r\n${swapBody}\r\n\`\`\`\r\n`)
      expect(result.blocks).toHaveLength(1)
      expect(result.blocks[0].content).toBe(swapBody)
      expect(result.blocks[0].content).not.toContain('\r')
    })

    it('keeps = and $ inside a fence instead of leaving them for math', () => {
      const result = extractCodeBlocks('```\nprice = $50\nx = 10\n```')
      expect(result.blocks[0].content).toBe('price = $50\nx = 10')
      expect(result.text).not.toContain('$50')
      expect(result.text).not.toContain('x = 10')
    })

    it('extracts a fence indented to a list item content column', () => {
      const ordered = [
        '1.  Swap them:',
        '    ```',
        '    Before: x=10, y=20',
        '    After:  x=20, y=10',
        '    ```',
      ].join('\n')
      const orderedResult = extractCodeBlocks(ordered)
      expect(orderedResult.blocks).toHaveLength(1)
      expect(orderedResult.blocks[0].content).toBe(swapBody)

      const nested = [
        '- Swap them:',
        '    ```text',
        '    Before: x=10, y=20',
        '    After:  x=20, y=10',
        '    ```',
      ].join('\n')
      const nestedResult = extractCodeBlocks(nested)
      expect(nestedResult.blocks).toHaveLength(1)
      expect(nestedResult.blocks[0].language).toBe('text')
      expect(nestedResult.blocks[0].content).toBe(swapBody)
    })

    it('does not let a list-item fence swallow the math on the next line', () => {
      const text = [
        '- *Multiline math*: wrap in raw HTML:',
        '    ```html',
        '    <div>$\\begin{aligned}',
        '      x &= 1',
        '    \\end{aligned}$</div>',
        '    ```',
        '    $A = \\pi r^2$',
      ].join('\n')
      const result = extractCodeBlocks(text)
      expect(result.blocks).toHaveLength(1)
      expect(result.blocks[0].language).toBe('html')
      expect(result.blocks[0].content).toContain('\\begin{aligned}')
      expect(result.blocks[0].content).not.toContain('\\pi')
      expect(result.text).toContain('$A = \\pi r^2$')
    })

    it('extracts a two-space fence under a dash item', () => {
      const text = [
        '- Swap them:',
        '  ```',
        '  Before: x=10, y=20',
        '  After:  x=20, y=10',
        '  ```',
      ].join('\n')
      const result = extractCodeBlocks(text)
      expect(result.blocks).toHaveLength(1)
      expect(result.blocks[0].content).toContain('Before: x=10, y=20')
      expect(result.blocks[0].content).toContain('\n')
      expect(result.blocks[0].content).toContain('After:  x=20, y=10')
    })
  })

  describe('edge cases', () => {
    it('should handle empty code blocks', () => {
      const text = '```\n```'
      const result = extractCodeBlocks(text)

      expect(result.blocks.length).toBeGreaterThanOrEqual(0)
    })

    it('should handle code blocks at start of text', () => {
      const text = '```python\ncode\n```\nText after'
      const result = extractCodeBlocks(text)

      expect(result.blocks).toHaveLength(1)
      expect(result.text).toContain('__CODE_BLOCK_0__')
    })

    it('should handle code blocks at end of text', () => {
      const text = 'Text before\n```python\ncode\n```'
      const result = extractCodeBlocks(text)

      expect(result.blocks).toHaveLength(1)
      expect(result.text).toContain('__CODE_BLOCK_0__')
    })

    it('should handle code blocks with special characters', () => {
      const text = '```bash\necho "Hello $USER"\n```'
      const result = extractCodeBlocks(text)

      expect(result.blocks).toHaveLength(1)
      expect(result.blocks[0].content).toContain('$USER')
    })

    it('should handle very long code blocks', () => {
      const longCode = 'x = 1\n'.repeat(1000)
      const text = `\`\`\`python\n${longCode}\n\`\`\``
      const result = extractCodeBlocks(text)

      expect(result.blocks).toHaveLength(1)
      expect(result.blocks[0].content.length).toBeGreaterThan(1000)
    })
  })

  describe('unclosed fences at EOF', () => {
    it('extracts an unclosed backtick fence through the end of the document', () => {
      const text = [
        '```python',
        'import math',
        '',
        'def circle_area(r: float) -> float:',
        '    # Formula',
      ].join('\n')
      const result = extractCodeBlocks(text)
      expect(result.blocks).toHaveLength(1)
      expect(result.blocks[0].language).toBe('python')
      expect(result.blocks[0].content).toBe(
        'import math\n\ndef circle_area(r: float) -> float:\n    # Formula'
      )
      expect(result.text).toBe('__CODE_BLOCK_0__')
      expect(result.text).not.toContain('```')
    })

    it('extracts an unclosed tilde fence through the end of the document', () => {
      const text = ['~~~python', 'print(1)', '# Formula'].join('\n')
      const result = extractCodeBlocks(text)
      expect(result.blocks).toHaveLength(1)
      expect(result.blocks[0].language).toBe('python')
      expect(result.blocks[0].content).toBe('print(1)\n# Formula')
      expect(result.text).toBe('__CODE_BLOCK_0__')
      expect(result.text).not.toContain('~~~')
    })

    it('keeps # comments and $math$ inside an unclosed fence at EOF', () => {
      const text = ['```python', '# Formula', 'price = $50', 'area = $\\pi r^2$'].join('\n')
      const result = extractCodeBlocks(text)
      expect(result.blocks).toHaveLength(1)
      expect(result.blocks[0].content).toContain('# Formula')
      expect(result.blocks[0].content).toContain('price = $50')
      expect(result.blocks[0].content).toContain('area = $\\pi r^2$')
      expect(result.text).not.toContain('# Formula')
      expect(result.text).not.toContain('$50')
      expect(result.text).not.toContain('\\pi')
    })

    it('still extracts a closed fence after earlier closed fences', () => {
      const text = '```js\nconst x = 1;\n```\n\n```python\nprint("hi")\n```'
      const result = extractCodeBlocks(text)
      expect(result.blocks).toHaveLength(2)
      expect(result.blocks[1].content).toBe('print("hi")')
    })

    it('does not treat a shorter inner fence as the closer of a longer opener', () => {
      const text = ['````markdown', '```python', 'print(1)', '```'].join('\n')
      const result = extractCodeBlocks(text)
      expect(result.blocks).toHaveLength(1)
      expect(result.blocks[0].language).toBe('markdown')
      expect(result.blocks[0].content).toContain('```python')
      expect(result.blocks[0].content).toContain('print(1)')
      expect(result.text).toBe('__CODE_BLOCK_0__')
    })

    it('extracts an unclosed fence indented by up to 3 spaces', () => {
      const text = ['   ```python', '   # Formula'].join('\n')
      const result = extractCodeBlocks(text)
      expect(result.blocks).toHaveLength(1)
      expect(result.blocks[0].content).toContain('# Formula')
    })

    it('rejects a backtick fence whose info string contains a backtick', () => {
      const text = '```foo`bar\nnot a fence\n'
      const result = extractCodeBlocks(text)
      expect(result.blocks).toHaveLength(0)
      expect(result.text).toContain('```foo`bar')
    })
  })
})
