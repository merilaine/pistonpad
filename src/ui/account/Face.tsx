/** The picture of an account, or the first letter of its login */
export const Face = ({
  login,
  picture,
  size = 40,
}: {
  readonly login: string;
  readonly picture: string | null;
  readonly size?: number;
}) =>
  picture ? (
    <img className="face" src={picture} alt="" width={size} height={size} />
  ) : (
    <span className="face" aria-hidden="true" style={{ width: size, height: size, fontSize: size * 0.42 }}>
      {login.slice(0, 1).toUpperCase()}
    </span>
  );
