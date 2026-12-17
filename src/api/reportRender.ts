import axios, { type AxiosError } from 'axios'
import type { ReportTemplate } from '@/views/reportTemplate/core/types'

const reportApi = axios.create({
  baseURL: import.meta.env.VITE_REPORT_API_BASE || '/report-api',
  timeout: 180000
})

export interface ServerTemplateSummary {
  id: string
  name: string
  createdAt: string
  updatedAt: string
}

export interface ServerTemplateDetail extends ServerTemplateSummary {
  template: ReportTemplate
  sampleData: Record<string, any>
  dictionary: Record<string, any>
}

export interface RenderOptions {
  fileName?: string
  docxMode?: 'visual'
}

export interface RenderedFile {
  blob: Blob
  fileName: string
}

async function errorMessage(error: unknown): Promise<string> {
  const axiosError = error as AxiosError
  const data = axiosError.response?.data
  if (data instanceof Blob) {
    try {
      const parsed = JSON.parse(await data.text())
      return parsed.message || parsed.error || `请求失败（${axiosError.response?.status}）`
    } catch {
      return `请求失败（${axiosError.response?.status}）`
    }
  }
  if (data && typeof data === 'object' && 'message' in data) {
    return String((data as any).message)
  }
  return axiosError.message || '请求失败'
}

function filenameFromHeaders(headers: Record<string, any>, fallback: string): string {
  const disposition = String(headers['content-disposition'] || headers['Content-Disposition'] || '')
  const encoded = disposition.match(/filename\*=UTF-8''([^;]+)/i)
  if (encoded?.[1]) {
    try {
      return decodeURIComponent(encoded[1])
    } catch {
      return encoded[1]
    }
  }
  const plain = disposition.match(/filename="?([^";]+)"?/i)
  return plain?.[1] ? decodeURIComponent(plain[1]) : fallback
}

export async function listServerTemplates(): Promise<ServerTemplateSummary[]> {
  try {
    const { data } = await reportApi.get('/api/v1/templates')
    return data
  } catch (error) {
    throw new Error(await errorMessage(error))
  }
}

export async function getServerTemplate(id: string): Promise<ServerTemplateDetail> {
  try {
    const { data } = await reportApi.get(`/api/v1/templates/${id}`)
    return data
  } catch (error) {
    throw new Error(await errorMessage(error))
  }
}

export async function saveServerTemplate(payload: {
  name: string
  template: ReportTemplate
  sampleData: Record<string, any>
  dictionary: Record<string, any>
}): Promise<ServerTemplateDetail> {
  try {
    const { data } = await reportApi.post('/api/v1/templates', payload)
    return data
  } catch (error) {
    throw new Error(await errorMessage(error))
  }
}

export async function updateServerTemplate(id: string, payload: {
  name: string
  template: ReportTemplate
  sampleData: Record<string, any>
  dictionary: Record<string, any>
}): Promise<ServerTemplateDetail> {
  try {
    const { data } = await reportApi.put(`/api/v1/templates/${id}`, payload)
    return data
  } catch (error) {
    throw new Error(await errorMessage(error))
  }
}

export async function deleteServerTemplate(id: string): Promise<void> {
  try {
    await reportApi.delete(`/api/v1/templates/${id}`)
  } catch (error) {
    throw new Error(await errorMessage(error))
  }
}

export async function renderServerReport(payload: {
  template: ReportTemplate
  data: Record<string, any>
  format: 'pdf' | 'docx'
  options?: RenderOptions
}): Promise<RenderedFile> {
  try {
    const response = await reportApi.post('/api/v1/render', payload, { responseType: 'blob' })
    const fallback = `${payload.template.settings.name || '报告'}.${payload.format === 'pdf' ? 'pdf' : 'docx'}`
    return {
      blob: response.data,
      fileName: filenameFromHeaders(response.headers as Record<string, any>, fallback)
    }
  } catch (error) {
    throw new Error(await errorMessage(error))
  }
}

export async function mergeServerPdfs(files: File[], pageRanges: string[], fileName: string): Promise<RenderedFile> {
  try {
    const form = new FormData()
    files.forEach(file => form.append('files', file))
    form.append('pageRanges', JSON.stringify(pageRanges))
    form.append('fileName', fileName)
    const response = await reportApi.post('/api/v1/merge-pdf', form, { responseType: 'blob' })
    return {
      blob: response.data,
      fileName: filenameFromHeaders(response.headers as Record<string, any>, fileName.endsWith('.pdf') ? fileName : `${fileName}.pdf`)
    }
  } catch (error) {
    throw new Error(await errorMessage(error))
  }
}

export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
