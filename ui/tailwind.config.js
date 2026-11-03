module.exports = {
  content: [
    './src/**/*.{js,jsx,ts,tsx}',
  ],
  theme: {
    extend: {
      borderRadius: {
        'sm': '6px',
        'DEFAULT': '8px',
        'md': '8px',
        'lg': '12px',
        'xl': '16px',
        '2xl': '20px',
      },
      // 覆盖 slate 为无蓝调的冷雾灰，与 antd 主题色阶、tailwind.css 变量保持同一套色值
      colors: {
        slate: {
          50: '#f7f8fa',
          100: '#f0f2f4',
          200: '#e3e6ea',
          300: '#c9ced5',
          400: '#9aa2ad',
          500: '#6d7681',
          600: '#4f5862',
          700: '#3b434c',
          800: '#262d34',
          900: '#141a21',
        },
      },
    },
  },
}
