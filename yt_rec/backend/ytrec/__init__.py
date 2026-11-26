import pymysql

pymysql.install_as_MySQLdb()   # Django's mysql backend wants mysqlclient; pymysql is pure python
