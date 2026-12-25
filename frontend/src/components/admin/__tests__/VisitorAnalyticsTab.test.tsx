import { render, screen, waitFor } from '@testing-library/react'
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../../contexts/AuthContext', () => ({
  useAuthHeaders: () => () => ({ Authorization: 'Bearer test' }),
}))

import VisitorAnalyticsTab from '../VisitorAnalyticsTab'

const ANALYTICS = {
  total_unique_visitors: 12,
  total_unique_devices: 9,
  total_comparisons: 40,
  unique_visitors_today: 3,
  unique_visitors_this_week: 6,
  unique_visitors_this_month: 10,
  authenticated_visitors: 4,
  anonymous_visitors: 8,
  daily_breakdown: [
    {
      date: '2026-12-25',
      unique_visitors: 3,
      total_comparisons: 5,
      anonymous_comparisons: 2,
      anonymous_unique_visitors: 2,
    },
  ],
  comparisons_today: 5,
  comparisons_this_week: 11,
  comparisons_this_month: 20,
  anonymous_comparisons_today: 2,
  anonymous_unique_ips_today: 2,
  anonymous_comparisons_this_week: 7,
  anonymous_unique_ips_this_week: 5,
  anonymous_comparisons_this_month: 14,
  anonymous_unique_ips_this_month: 8,
  anonymous_comparisons_all: 22,
  anonymous_unique_ips_all: 8,
  anonymous_unique_devices_all: 6,
}

describe('VisitorAnalyticsTab anonymous breakdown', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify(ANALYTICS), { status: 200 }))
    )
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it('renders anonymous comparison totals and daily anonymous counts', async () => {
    render(<VisitorAnalyticsTab />)

    await waitFor(() => screen.getByTestId('anonymous-comparisons-breakdown'))

    expect(screen.getByRole('heading', { name: /Anonymous Comparisons/i })).toBeInTheDocument()
    expect(screen.getByText('22')).toBeInTheDocument()
    expect(screen.getAllByText(/8 unique IPs/).length).toBeGreaterThan(0)
    expect(screen.getByText(/6 unique devices/)).toBeInTheDocument()
    expect(screen.getByText('Anonymous Runs')).toBeInTheDocument()
    expect(screen.getByText('Anonymous IPs')).toBeInTheDocument()
    expect(screen.getAllByText('2').length).toBeGreaterThan(0)
  })
})
