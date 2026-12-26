n = int(input())

h = 2 ** n - 1
w = 2 * h - 1

board = [[' '] * w for _ in range(h)]


def draw(n, y, x):
    if n == 1:
        board[y][x] = '*'
        return

    height = 2 ** n - 1

    if n % 2 == 1:
        # 정삼각형
        for i in range(height):
            board[y + i][x - i] = '*'
            board[y + i][x + i] = '*'

        # 밑변
        for i in range(x - height + 1, x + height):
            board[y + height - 1][i] = '*'

        draw(n - 1, y + height // 2, x)

    else:
        # 역삼각형
        for i in range(height):
            d = height - 1 - i
            board[y + i][x - d] = '*'
            board[y + i][x + d] = '*'

        # 윗변
        for i in range(x - height + 1, x + height):
            board[y][i] = '*'

        draw(n - 1, y + 1, x)


draw(n, 0, w // 2)

for row in board:
    print(''.join(row).rstrip())