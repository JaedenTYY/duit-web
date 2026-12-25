import type { AxiosRequestConfig } from 'axios'
import api from '@/lib/api'
import { practicing } from '@/practice/practicing'

export function orvalMutator<T>(config: AxiosRequestConfig): Promise<T> {
  if (practicing.value) {
    return import('@/practice/sampleAccount').then(({ answerFromSample }) => answerFromSample<T>(config))
  }
  return api.request<T>(config).then((response) => response.data)
}
