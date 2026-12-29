export const GET_CURRENT_TIME_TOOL = {
    type: 'function',
    function: {
        name: 'get_current_time',
        description:
            '获取当前本地时间。当用户询问现在几点、今天日期、当前时间或时区相关的此刻时间时调用。',
        parameters: {
            type: 'object',
            properties: {},
            additionalProperties: false
        }
    }
} as const