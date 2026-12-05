import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PageHeader, StatCard, StatusBadge } from './UiPrimitives';

describe('UiPrimitives', () => {
  it('renders PageHeader with title, subtitle, and actions', () => {
    render(
      <PageHeader
        title="Daily Expenses"
        subtitle="Track operational spending"
        actions={<button type="button">Add Expense</button>}
      />,
    );

    expect(screen.getByRole('heading', { level: 1, name: 'Daily Expenses' })).toBeInTheDocument();
    expect(screen.getByText('Track operational spending')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add Expense' })).toBeInTheDocument();
  });

  it('renders StatCard with label, value, and hint', () => {
    render(<StatCard label="Today Expenses" value="₹1,450.00" hint="3 entries" accent="amber" />);
    expect(screen.getByText('Today Expenses')).toBeInTheDocument();
    expect(screen.getByText('₹1,450.00')).toBeInTheDocument();
    expect(screen.getByText('3 entries')).toBeInTheDocument();
  });

  it('renders StatusBadge text across tones', () => {
    render(
      <div>
        <StatusBadge status="OPEN" tone="amber" />
        <StatusBadge status="CLOSED" tone="green" />
      </div>,
    );
    expect(screen.getByText('OPEN')).toBeInTheDocument();
    expect(screen.getByText('CLOSED')).toBeInTheDocument();
  });
});
