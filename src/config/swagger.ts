import type { OpenAPIV3 } from 'openapi-types';

export const swaggerSpec: OpenAPIV3.Document = {
  openapi: '3.0.3',
  info: {
    title: 'RestaurantOS API',
    version: '1.0.0',
    description:
      'Centralized restaurant operations management backend (Food Production, Staff/Payroll/Function DB foundations).',
  },
  servers: [
    {
      url: '/api/v1',
      description: 'API v1',
    },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      },
    },
    schemas: {
      ErrorResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: false },
          error: {
            type: 'object',
            properties: {
              code: { type: 'string', example: 'VALIDATION_ERROR' },
              message: { type: 'string', example: 'Request validation failed' },
              details: { type: 'object', nullable: true },
            },
          },
          requestId: { type: 'string', format: 'uuid' },
        },
      },
      LoginRequest: {
        type: 'object',
        required: ['email', 'password'],
        properties: {
          email: { type: 'string', format: 'email' },
          password: { type: 'string', format: 'password' },
        },
      },
      RefreshRequest: {
        type: 'object',
        required: ['refreshToken'],
        properties: {
          refreshToken: { type: 'string' },
        },
      },
      CreateFoodItemRequest: {
        type: 'object',
        required: ['tamilName', 'mealCodes'],
        properties: {
          tamilName: { type: 'string', example: 'மசால் தோசை' },
          englishName: { type: 'string', nullable: true, example: 'Masala Dosa' },
          unitType: {
            type: 'string',
            nullable: true,
            enum: ['PIECES', 'KILOGRAMS', 'GRAMS', 'LITRES', 'MILLILITRES', 'PORTIONS', 'PLATES', 'CUSTOM'],
          },
          customUnitName: { type: 'string', nullable: true },
          mealCodes: {
            type: 'array',
            items: { type: 'string', enum: ['BREAKFAST', 'LUNCH', 'DINNER'] },
          },
        },
      },
      UpdateFoodItemUnitRequest: {
        type: 'object',
        required: ['unitType'],
        properties: {
          unitType: {
            type: 'string',
            enum: ['PIECES', 'KILOGRAMS', 'GRAMS', 'LITRES', 'MILLILITRES', 'PORTIONS', 'PLATES', 'CUSTOM'],
          },
          customUnitName: { type: 'string', nullable: true },
        },
      },
      CreateMealSessionRequest: {
        type: 'object',
        required: ['businessDate', 'mealCode'],
        properties: {
          businessDate: { type: 'string', format: 'date', example: '2026-11-29' },
          mealCode: { type: 'string', enum: ['BREAKFAST', 'LUNCH', 'DINNER'] },
          notes: { type: 'string', nullable: true },
        },
      },
      CreateFoodEntryRequest: {
        type: 'object',
        required: ['foodItemId', 'cookedQty', 'remainingQty'],
        properties: {
          foodItemId: { type: 'string', format: 'uuid' },
          cookedQty: { type: 'string', example: '100.000' },
          remainingQty: { type: 'string', example: '20.000' },
          wastageQty: { type: 'string', example: '5.000', default: '0' },
          notes: { type: 'string', nullable: true },
        },
      },
      UpdateFoodEntryRequest: {
        type: 'object',
        properties: {
          cookedQty: { type: 'string', example: '100.000' },
          remainingQty: { type: 'string', example: '15.000' },
          wastageQty: { type: 'string', example: '5.000' },
          notes: { type: 'string', nullable: true },
        },
      },
      ReopenSessionRequest: {
        type: 'object',
        required: ['reason'],
        properties: {
          reason: { type: 'string', example: 'Correction needed for wastage count' },
        },
      },
    },
  },
  paths: {
    '/health': {
      get: {
        tags: ['System'],
        summary: 'Health check',
        responses: {
          200: { description: 'Service is healthy' },
        },
      },
    },
    '/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Owner login',
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/LoginRequest' } },
          },
        },
        responses: {
          200: { description: 'Login successful with access & refresh tokens' },
          401: { description: 'Invalid credentials' },
          429: { description: 'Rate limit exceeded' },
        },
      },
    },
    '/auth/refresh': {
      post: {
        tags: ['Auth'],
        summary: 'Rotate refresh token and issue new access token',
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/RefreshRequest' } },
          },
        },
        responses: {
          200: { description: 'Tokens rotated' },
          401: { description: 'Invalid, expired, or reused refresh token' },
        },
      },
    },
    '/auth/logout': {
      post: {
        tags: ['Auth'],
        summary: 'Revoke refresh token',
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/RefreshRequest' } },
          },
        },
        responses: {
          200: { description: 'Logged out' },
        },
      },
    },
    '/auth/me': {
      get: {
        tags: ['Auth'],
        summary: 'Get authenticated owner and restaurant profile',
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: 'Owner profile' },
          401: { description: 'Unauthorized' },
        },
      },
    },
    '/meal-types': {
      get: {
        tags: ['Food'],
        summary: 'List meal types and their assigned active food items',
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: 'Meal types with assigned items' },
        },
      },
    },
    '/food-items': {
      get: {
        tags: ['Food'],
        summary: 'List food items with pagination and filters',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 50 } },
          { name: 'mealCode', in: 'query', schema: { type: 'string', enum: ['BREAKFAST', 'LUNCH', 'DINNER'] } },
          { name: 'isActive', in: 'query', schema: { type: 'boolean' } },
          { name: 'unitConfigured', in: 'query', schema: { type: 'boolean' } },
          { name: 'search', in: 'query', schema: { type: 'string' } },
        ],
        responses: { 200: { description: 'Paginated food items' } },
      },
      post: {
        tags: ['Food'],
        summary: 'Create a master food item and assign to meals',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/CreateFoodItemRequest' } },
          },
        },
        responses: {
          201: { description: 'Food item created' },
          400: { description: 'Validation error' },
          409: { description: 'Duplicate Tamil name' },
        },
      },
    },
    '/food-items/{id}': {
      get: {
        tags: ['Food'],
        summary: 'Get food item by ID',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { 200: { description: 'Food item details' }, 404: { description: 'Not found' } },
      },
      patch: {
        tags: ['Food'],
        summary: 'Update food item metadata or meal assignments',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { 200: { description: 'Food item updated' } },
      },
    },
    '/food-items/{id}/unit': {
      patch: {
        tags: ['Food'],
        summary: 'Configure measurement unit for a food item',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/UpdateFoodItemUnitRequest' } },
          },
        },
        responses: { 200: { description: 'Unit updated' } },
      },
    },
    '/meal-sessions': {
      post: {
        tags: ['Meal Sessions'],
        summary: 'Create a meal session (DRAFT)',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'Idempotency-Key', in: 'header', schema: { type: 'string' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/CreateMealSessionRequest' } },
          },
        },
        responses: {
          201: { description: 'Meal session created' },
          409: { description: 'Duplicate session for date and meal' },
        },
      },
      get: {
        tags: ['Meal Sessions'],
        summary: 'List meal sessions',
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: 'Paginated meal sessions' } },
      },
    },
    '/meal-sessions/by-date/{date}': {
      get: {
        tags: ['Meal Sessions'],
        summary: 'Get all meal sessions for a specific date (YYYY-MM-DD)',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'date', in: 'path', required: true, schema: { type: 'string', format: 'date' } }],
        responses: { 200: { description: 'Meal sessions for date' } },
      },
    },
    '/meal-sessions/{id}': {
      get: {
        tags: ['Meal Sessions'],
        summary: 'Get meal session details with entries and assigned food items',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { 200: { description: 'Meal session details' } },
      },
    },
    '/meal-sessions/{id}/entries': {
      post: {
        tags: ['Food Entries'],
        summary: 'Record a food entry in a DRAFT meal session (backend calculates soldQty)',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          { name: 'Idempotency-Key', in: 'header', schema: { type: 'string' } },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/CreateFoodEntryRequest' } },
          },
        },
        responses: {
          201: { description: 'Food entry created' },
          400: { description: 'Validation error (e.g. negative qty, remaining+wastage > cooked)' },
          409: { description: 'Session closed or duplicate entry' },
          422: { description: 'Unit not configured or item not assigned to meal' },
        },
      },
    },
    '/meal-sessions/{id}/entries/{entryId}': {
      patch: {
        tags: ['Food Entries'],
        summary: 'Update a food entry in a DRAFT meal session',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
          { name: 'entryId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/UpdateFoodEntryRequest' } },
          },
        },
        responses: {
          200: { description: 'Food entry updated' },
          409: { description: 'Session is closed' },
        },
      },
    },
    '/meal-sessions/{id}/close': {
      post: {
        tags: ['Meal Sessions'],
        summary: 'Close a meal session (makes entries immutable)',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        responses: { 200: { description: 'Session closed' }, 409: { description: 'Already closed' } },
      },
    },
    '/meal-sessions/{id}/reopen': {
      post: {
        tags: ['Meal Sessions'],
        summary: 'Reopen a closed meal session (owner-authorized, audited)',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/ReopenSessionRequest' } },
          },
        },
        responses: { 200: { description: 'Session reopened' }, 409: { description: 'Already DRAFT' } },
      },
    },
    '/reports/food/daily': {
      get: {
        tags: ['Reports'],
        summary: 'Daily food production, sold, remaining, and wastage report grouped by unit',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'date', in: 'query', schema: { type: 'string', format: 'date' } }],
        responses: { 200: { description: 'Daily food report' } },
      },
    },
    '/reports/food/history': {
      get: {
        tags: ['Reports'],
        summary: 'Paginated historical food entries',
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: 'Food history report' } },
      },
    },
    '/reports/food/meal-summary': {
      get: {
        tags: ['Reports'],
        summary: 'Meal-wise production and sales summary grouped by unit',
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: 'Meal summary report' } },
      },
    },
    '/reports/food/wastage': {
      get: {
        tags: ['Reports'],
        summary: 'Wastage report grouped by food item and unit',
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: 'Wastage report' } },
      },
    },
  },
};
