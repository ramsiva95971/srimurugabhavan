import { describe, expect, it } from 'vitest';
import { ApiClientError, getApiErrorMessage, getApiValidationDetails } from './api';

describe('API validation error helpers', () => {
  it('extracts fieldErrors and summaryMessage from ApiClientError details', () => {
    const err = new ApiClientError('Request validation failed', 400, 'VALIDATION_ERROR', [
      { path: 'customerPhone', message: 'Enter a valid phone number (at least 5 characters)' },
      { path: 'items.0.quantity', message: 'Quantity must be greater than zero' },
    ]);

    const result = getApiValidationDetails(err);
    expect(result.fieldErrors.customerPhone).toBe(
      'Enter a valid phone number (at least 5 characters)',
    );
    expect(result.fieldErrors['items.0.quantity']).toBe('Quantity must be greater than zero');
    expect(result.fieldErrors.quantity).toBe('Quantity must be greater than zero');
    expect(result.summaryMessage).toBe('Enter a valid phone number (at least 5 characters)');
    expect(getApiErrorMessage(err, 'Fallback')).toBe(
      'Enter a valid phone number (at least 5 characters)',
    );
  });

  it('falls back cleanly for non-validation ApiClientError and unknown errors', () => {
    const conflictErr = new ApiClientError('Duplicate staff code', 409, 'CONFLICT');
    expect(getApiValidationDetails(conflictErr)).toEqual({
      fieldErrors: {},
      summaryMessage: null,
    });
    expect(getApiErrorMessage(conflictErr, 'Failed to save')).toBe('Duplicate staff code');
    expect(getApiErrorMessage(new Error('Internal stack'), 'Failed to save')).toBe(
      'Failed to save',
    );
  });
});
